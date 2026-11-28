-- Simulated payment (E-Wallet QR / COD 20% down payment) and server-enforced
-- order fulfillment lifecycle. Forward-only; preserves all legacy orders.
-- Legacy orders (created before this migration) keep their existing statuses,
-- show payment as "not recorded", and remain manageable without payment rules.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='fulfillment_orders') THEN
    RAISE EXCEPTION 'Requires the reviewed delivery checkout migration (20261126100000).';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='checkout_payments') THEN
    RAISE EXCEPTION 'checkout_payments already exists; refusing to replay.';
  END IF;
END;
$preflight$;

-- ---------------------------------------------------------------------------
-- Schema additions (all nullable / defaulted: no legacy row is rewritten)
-- ---------------------------------------------------------------------------
ALTER TABLE public.fulfillment_orders
  ADD COLUMN is_legacy boolean NOT NULL DEFAULT false,
  ADD COLUMN buyer_display_name text,
  ADD COLUMN seller_display_name text,
  ADD COLUMN destination_barangay text,
  ADD COLUMN destination_landmark text,
  ADD COLUMN delivery_instructions text,
  ADD COLUMN road_duration_minutes integer CHECK (road_duration_minutes IS NULL OR road_duration_minutes >= 0),
  ADD COLUMN accepted_at timestamptz,
  ADD COLUMN preparing_at timestamptz,
  ADD COLUMN dispatched_at timestamptz,
  ADD COLUMN delivered_at timestamptz,
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN declined_at timestamptz,
  ADD COLUMN cancellation_reason text,
  ADD COLUMN decline_reason text,
  ADD COLUMN cod_collected_at timestamptz;

-- Existing production orders are legacy: readable, manageable, never retro-paid.
UPDATE public.fulfillment_orders SET is_legacy = true WHERE is_legacy = false;

ALTER TABLE public.fulfillment_orders DROP CONSTRAINT IF EXISTS fulfillment_orders_fulfillment_status_check;
ALTER TABLE public.fulfillment_orders ADD CONSTRAINT fulfillment_orders_fulfillment_status_check
  CHECK (fulfillment_status IN (
    'pending_coordination','ready_for_pickup','in_transit','completed','cancelled',
    'pending_acceptance','accepted','preparing','awaiting_confirmation','declined'
  ));

-- One simulated payment record per checkout request (shared by its seller orders).
CREATE TABLE public.checkout_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES auth.users(id),
  request_id uuid NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('ewallet','cod')),
  is_simulation boolean NOT NULL DEFAULT true CHECK (is_simulation = true),
  total_amount numeric(12,2) NOT NULL CHECK (total_amount >= 0),
  required_initial_amount numeric(12,2) NOT NULL CHECK (required_initial_amount >= 0),
  paid_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  outstanding_balance numeric(12,2) NOT NULL CHECK (outstanding_balance >= 0),
  payment_reference text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment','down_payment_recorded','fully_paid','voided','refunded')),
  qr_payload text NOT NULL,
  checkout_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  voided_at timestamptz,
  refunded_at timestamptz,
  UNIQUE (buyer_id, request_id),
  CHECK (required_initial_amount <= total_amount),
  CHECK (paid_amount + outstanding_balance = total_amount),
  CHECK ((payment_method = 'ewallet' AND required_initial_amount = total_amount)
      OR (payment_method = 'cod' AND required_initial_amount = round(total_amount * 0.20, 2)))
);

-- Append-only event log; written only by SECURITY DEFINER functions.
CREATE TABLE public.fulfillment_order_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fulfillment_order_id uuid NOT NULL REFERENCES public.fulfillment_orders(id) ON DELETE CASCADE,
  event text NOT NULL,
  actor_id uuid,
  actor_role text NOT NULL CHECK (actor_role IN ('buyer','seller','system')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.checkout_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_order_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkout_payments, public.fulfillment_order_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.checkout_payments, public.fulfillment_order_events TO authenticated;
CREATE POLICY checkout_payments_buyer ON public.checkout_payments FOR SELECT TO authenticated
  USING (buyer_id = auth.uid());
CREATE POLICY fulfillment_order_events_participants ON public.fulfillment_order_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.fulfillment_orders o WHERE o.id = fulfillment_order_id AND (o.buyer_id = auth.uid() OR o.seller_id = auth.uid())));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.siklo_display_name(p_user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name','')), '')
  FROM auth.users u WHERE u.id = p_user;
$fn$;
REVOKE ALL ON FUNCTION public.siklo_display_name(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.siklo_order_payment_state(p_order public.fulfillment_orders)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT CASE
    WHEN p_order.is_legacy THEN 'not_recorded'
    WHEN p_order.fulfillment_status IN ('cancelled','declined') AND p.paid_amount > 0 THEN 'refunded'
    WHEN p_order.fulfillment_status IN ('cancelled','declined') THEN 'voided'
    WHEN p_order.cod_collected_at IS NOT NULL AND p.payment_method = 'cod' THEN 'fully_paid'
    ELSE p.status
  END
  FROM public.checkout_payments p
  WHERE p.buyer_id = p_order.buyer_id AND p.request_id = p_order.request_id;
$fn$;
REVOKE ALL ON FUNCTION public.siklo_order_payment_state(public.fulfillment_orders) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Checkout payment session: amounts come only from the trusted quotation.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_checkout_payment(
  p_destination jsonb, p_items jsonb, p_selections jsonb, p_request_id uuid, p_payment_method text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_buyer uuid := auth.uid(); v_quote jsonb; v_group jsonb; v_selection jsonb; v_option jsonb;
  v_total numeric := 0; v_required numeric; v_existing public.checkout_payments%ROWTYPE;
  v_reference text; v_payload text; v_snapshot jsonb;
BEGIN
  IF v_buyer IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' <> '3' THEN RAISE EXCEPTION 'Buyer authentication is required'; END IF;
  IF p_request_id IS NULL THEN RAISE EXCEPTION 'A checkout request id is required'; END IF;
  IF p_payment_method IS NULL OR p_payment_method NOT IN ('ewallet','cod') THEN RAISE EXCEPTION 'A valid payment method is required'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_buyer::text || p_request_id::text, 0));

  -- Never allow re-pricing an already-placed checkout.
  IF EXISTS (SELECT 1 FROM public.fulfillment_orders WHERE buyer_id = v_buyer AND request_id = p_request_id) THEN
    RAISE EXCEPTION 'This checkout has already been placed as an order';
  END IF;

  v_quote := public.get_delivery_quote(p_destination, p_items);
  IF jsonb_typeof(p_selections) <> 'array' THEN RAISE EXCEPTION 'Delivery selections are required'; END IF;
  FOR v_group IN SELECT value FROM jsonb_array_elements(v_quote->'seller_groups') LOOP
    SELECT value INTO v_selection FROM jsonb_array_elements(p_selections) WHERE value->>'seller_id' = v_group->>'seller_id' LIMIT 1;
    IF v_selection IS NULL THEN RAISE EXCEPTION 'A delivery method is required for every seller'; END IF;
    SELECT value INTO v_option FROM jsonb_array_elements(v_group->'options')
      WHERE value->>'method' = v_selection->>'method' AND coalesce(value->>'service','') = coalesce(v_selection->>'service','') AND value->>'status' = 'available' LIMIT 1;
    IF v_option IS NULL THEN RAISE EXCEPTION 'Selected delivery option is no longer available'; END IF;
    v_total := v_total + (v_group->>'goods_subtotal')::numeric + (v_option->>'fee')::numeric;
  END LOOP;
  v_required := CASE WHEN p_payment_method = 'ewallet' THEN v_total ELSE round(v_total * 0.20, 2) END;

  SELECT * INTO v_existing FROM public.checkout_payments WHERE buyer_id = v_buyer AND request_id = p_request_id;
  IF FOUND THEN
    IF v_existing.status <> 'pending_payment' THEN RAISE EXCEPTION 'This checkout payment can no longer be modified'; END IF;
    IF v_existing.payment_method = p_payment_method AND v_existing.total_amount = v_total AND v_existing.expires_at > now() THEN
      RETURN jsonb_build_object('payment_id', v_existing.id, 'payment_reference', v_existing.payment_reference,
        'payment_method', v_existing.payment_method, 'total_amount', v_existing.total_amount,
        'required_amount', v_existing.required_initial_amount, 'outstanding_balance', v_existing.outstanding_balance,
        'qr_payload', v_existing.qr_payload, 'expires_at', v_existing.expires_at, 'status', v_existing.status);
    END IF;
    -- Expired or re-priced unpaid session: rotate to a fresh reference on the
    -- same row. Paid sessions were rejected above; nothing paid is ever reset.
    v_reference := 'SIKLO-SIM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
    v_payload := 'siklo-sim-pay:' || v_reference;
    UPDATE public.checkout_payments SET payment_method = p_payment_method, total_amount = v_total,
      required_initial_amount = v_required, paid_amount = 0, outstanding_balance = v_total,
      payment_reference = v_reference, status = 'pending_payment', qr_payload = v_payload,
      checkout_snapshot = jsonb_build_object('destination', p_destination, 'items', p_items, 'selections', p_selections),
      created_at = now(), expires_at = now() + interval '15 minutes', paid_at = NULL, voided_at = NULL, refunded_at = NULL
      WHERE id = v_existing.id RETURNING * INTO v_existing;
    RETURN jsonb_build_object('payment_id', v_existing.id, 'payment_reference', v_existing.payment_reference,
      'payment_method', v_existing.payment_method, 'total_amount', v_existing.total_amount,
      'required_amount', v_existing.required_initial_amount, 'outstanding_balance', v_existing.outstanding_balance,
      'qr_payload', v_existing.qr_payload, 'expires_at', v_existing.expires_at, 'status', v_existing.status);
  END IF;

  v_reference := 'SIKLO-SIM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_payload := 'siklo-sim-pay:' || v_reference;
  v_snapshot := jsonb_build_object('destination', p_destination, 'items', p_items, 'selections', p_selections);
  INSERT INTO public.checkout_payments (buyer_id, request_id, payment_method, total_amount, required_initial_amount,
    outstanding_balance, payment_reference, qr_payload, checkout_snapshot, expires_at)
  VALUES (v_buyer, p_request_id, p_payment_method, v_total, v_required, v_total, v_reference, v_payload, v_snapshot, now() + interval '15 minutes')
  RETURNING * INTO v_existing;
  RETURN jsonb_build_object('payment_id', v_existing.id, 'payment_reference', v_existing.payment_reference,
    'payment_method', v_existing.payment_method, 'total_amount', v_existing.total_amount,
    'required_amount', v_existing.required_initial_amount, 'outstanding_balance', v_existing.outstanding_balance,
    'qr_payload', v_existing.qr_payload, 'expires_at', v_existing.expires_at, 'status', v_existing.status);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- Buyer-only simulated payment confirmation.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.simulate_checkout_payment(p_payment_reference text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_buyer uuid := auth.uid(); v_payment public.checkout_payments%ROWTYPE;
BEGIN
  IF v_buyer IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' <> '3' THEN RAISE EXCEPTION 'Buyer authentication is required'; END IF;
  IF nullif(btrim(p_payment_reference), '') IS NULL THEN RAISE EXCEPTION 'A payment reference is required'; END IF;
  SELECT * INTO v_payment FROM public.checkout_payments WHERE payment_reference = btrim(p_payment_reference) FOR UPDATE;
  IF NOT FOUND OR v_payment.buyer_id <> v_buyer THEN RAISE EXCEPTION 'Payment reference not found for this Buyer'; END IF;
  IF v_payment.status IN ('down_payment_recorded','fully_paid') THEN
    RETURN jsonb_build_object('payment_id', v_payment.id, 'status', v_payment.status, 'paid_amount', v_payment.paid_amount,
      'outstanding_balance', v_payment.outstanding_balance, 'already_recorded', true);
  END IF;
  IF v_payment.status <> 'pending_payment' THEN RAISE EXCEPTION 'Payment reference is no longer valid'; END IF;
  IF v_payment.expires_at <= now() THEN
    UPDATE public.checkout_payments SET status = 'voided', voided_at = now() WHERE id = v_payment.id;
    RAISE EXCEPTION 'Payment reference has expired. Return to checkout and start again.';
  END IF;
  UPDATE public.checkout_payments SET paid_amount = required_initial_amount,
    outstanding_balance = total_amount - required_initial_amount,
    status = CASE WHEN payment_method = 'ewallet' THEN 'fully_paid' ELSE 'down_payment_recorded' END,
    paid_at = now()
  WHERE id = v_payment.id RETURNING * INTO v_payment;
  RETURN jsonb_build_object('payment_id', v_payment.id, 'status', v_payment.status, 'paid_amount', v_payment.paid_amount,
    'outstanding_balance', v_payment.outstanding_balance, 'already_recorded', false);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- Payment-gated idempotent checkout (legacy 4-arg function stays for compatibility
-- but is revoked from authenticated; the app uses this 5-arg overload).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_delivery_checkout(
  p_destination jsonb, p_items jsonb, p_selections jsonb, p_request_id uuid, p_payment_reference text)
RETURNS SETOF public.fulfillment_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_quote jsonb; v_group jsonb; v_selection jsonb; v_option jsonb; v_payment public.checkout_payments%ROWTYPE;
  v_order public.fulfillment_orders%ROWTYPE; v_buyer uuid := auth.uid();
  v_barangay text; v_landmark text; v_instructions text; v_total numeric := 0;
BEGIN
  IF v_buyer IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' <> '3' THEN RAISE EXCEPTION 'Buyer authentication is required'; END IF;
  IF p_request_id IS NULL THEN RAISE EXCEPTION 'A checkout request id is required'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_buyer::text || p_request_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.fulfillment_orders WHERE buyer_id = v_buyer AND request_id = p_request_id) THEN
    RETURN QUERY SELECT * FROM public.fulfillment_orders WHERE buyer_id = v_buyer AND request_id = p_request_id ORDER BY created_at; RETURN;
  END IF;

  SELECT * INTO v_payment FROM public.checkout_payments WHERE payment_reference = btrim(coalesce(p_payment_reference,'')) FOR UPDATE;
  IF NOT FOUND OR v_payment.buyer_id <> v_buyer OR v_payment.request_id <> p_request_id THEN
    RAISE EXCEPTION 'A valid simulated payment is required before placing the order';
  END IF;
  IF v_payment.status NOT IN ('down_payment_recorded','fully_paid') OR v_payment.paid_amount <> v_payment.required_initial_amount THEN
    RAISE EXCEPTION 'The required simulated payment has not been completed';
  END IF;
  IF v_payment.checkout_snapshot->'items' <> p_items OR v_payment.checkout_snapshot->'selections' <> p_selections
     OR v_payment.checkout_snapshot->'destination'->>'locality' <> p_destination->>'locality'
     OR v_payment.checkout_snapshot->'destination'->>'province' <> p_destination->>'province' THEN
    RAISE EXCEPTION 'Checkout details changed after payment. Start the payment again.';
  END IF;

  v_barangay := nullif(btrim(p_destination->>'barangay'), '');
  v_landmark := nullif(btrim(p_destination->>'landmark'), '');
  v_instructions := nullif(btrim(p_destination->>'instructions'), '');
  IF v_barangay IS NULL THEN RAISE EXCEPTION 'A confirmed barangay is required for new orders'; END IF;

  v_quote := public.get_delivery_quote(p_destination, p_items);
  FOR v_group IN SELECT value FROM jsonb_array_elements(v_quote->'seller_groups') LOOP
    SELECT value INTO v_selection FROM jsonb_array_elements(p_selections) WHERE value->>'seller_id' = v_group->>'seller_id' LIMIT 1;
    IF v_selection IS NULL THEN RAISE EXCEPTION 'A delivery method is required for every seller'; END IF;
    SELECT value INTO v_option FROM jsonb_array_elements(v_group->'options')
      WHERE value->>'method' = v_selection->>'method' AND coalesce(value->>'service','') = coalesce(v_selection->>'service','') AND value->>'status' = 'available' LIMIT 1;
    IF v_option IS NULL THEN RAISE EXCEPTION 'Selected delivery option is no longer available'; END IF;
    v_total := v_total + (v_group->>'goods_subtotal')::numeric + (v_option->>'fee')::numeric;
  END LOOP;
  IF v_total <> v_payment.total_amount THEN RAISE EXCEPTION 'Order quotation changed after payment. Start the payment again.'; END IF;

  FOR v_group IN SELECT value FROM jsonb_array_elements(v_quote->'seller_groups') LOOP
    SELECT value INTO v_selection FROM jsonb_array_elements(p_selections) WHERE value->>'seller_id' = v_group->>'seller_id' LIMIT 1;
    SELECT value INTO v_option FROM jsonb_array_elements(v_group->'options')
      WHERE value->>'method' = v_selection->>'method' AND coalesce(value->>'service','') = coalesce(v_selection->>'service','') AND value->>'status' = 'available' LIMIT 1;
    INSERT INTO public.fulfillment_orders (buyer_id, seller_id, request_id, fulfillment_method, fulfillment_status, courier_status,
      destination_locality, destination_province, destination_barangay, destination_landmark, delivery_instructions,
      destination_latitude, destination_longitude, road_distance_km, road_duration_minutes,
      goods_subtotal, delivery_fee, total_amount, quotation_snapshot,
      buyer_display_name, seller_display_name, is_legacy)
    VALUES (v_buyer, (v_group->>'seller_id')::uuid, p_request_id, v_option->>'method', 'pending_acceptance',
      coalesce(v_option->>'courier_status','unbooked'),
      p_destination->>'locality', p_destination->>'province', v_barangay, v_landmark, v_instructions,
      nullif(p_destination->>'latitude','')::double precision, nullif(p_destination->>'longitude','')::double precision,
      nullif(v_option->>'distance_km','')::numeric, nullif(v_option->>'estimated_duration_minutes','')::integer,
      (v_group->>'goods_subtotal')::numeric, (v_option->>'fee')::numeric,
      (v_group->>'goods_subtotal')::numeric + (v_option->>'fee')::numeric,
      jsonb_build_object('quote', v_group, 'selected_option', v_option),
      public.siklo_display_name(v_buyer), public.siklo_display_name((v_group->>'seller_id')::uuid), false)
    RETURNING * INTO v_order;
    INSERT INTO public.fulfillment_order_items (fulfillment_order_id, listing_id, quantity, unit_price)
      SELECT v_order.id, (x->>'listing_id')::bigint, (x->>'quantity')::integer, (x->>'unit_price')::numeric
      FROM jsonb_array_elements(v_group->'items') x;
    INSERT INTO public.fulfillment_order_events (fulfillment_order_id, event, actor_id, actor_role, note)
      VALUES (v_order.id, 'placed', v_buyer, 'buyer',
        'Simulated ' || CASE WHEN v_payment.payment_method = 'ewallet' THEN 'full E-Wallet payment' ELSE '20% COD down payment' END || ' recorded.');
    RETURN NEXT v_order;
  END LOOP;
END;
$fn$;

REVOKE ALL ON FUNCTION public.confirm_delivery_checkout(jsonb,jsonb,jsonb,uuid) FROM PUBLIC, authenticated;
REVOKE ALL ON FUNCTION public.create_checkout_payment(jsonb,jsonb,jsonb,uuid,text),
  public.simulate_checkout_payment(text),
  public.confirm_delivery_checkout(jsonb,jsonb,jsonb,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_checkout_payment(jsonb,jsonb,jsonb,uuid,text),
  public.simulate_checkout_payment(text),
  public.confirm_delivery_checkout(jsonb,jsonb,jsonb,uuid,text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Seller fulfillment state machine
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seller_order_action(p_order_id uuid, p_action text, p_reason text DEFAULT NULL)
RETURNS public.fulfillment_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_seller uuid := auth.uid(); v_order public.fulfillment_orders%ROWTYPE; v_next text; v_event text; v_note text;
BEGIN
  IF v_seller IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' <> '2' THEN RAISE EXCEPTION 'Seller authentication is required'; END IF;
  SELECT * INTO v_order FROM public.fulfillment_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.seller_id <> v_seller THEN RAISE EXCEPTION 'Order not found for this Seller'; END IF;
  v_note := nullif(btrim(p_reason), '');

  IF p_action = 'accept' THEN
    IF v_order.fulfillment_status NOT IN ('pending_acceptance','pending_coordination') THEN RAISE EXCEPTION 'Only a pending order can be accepted'; END IF;
    v_next := 'accepted'; v_event := 'accepted';
    UPDATE public.fulfillment_orders SET accepted_at = now() WHERE id = v_order.id;
  ELSIF p_action = 'decline' THEN
    IF v_order.fulfillment_status NOT IN ('pending_acceptance','pending_coordination') THEN RAISE EXCEPTION 'Only a pending order can be declined'; END IF;
    IF v_note IS NULL OR length(v_note) < 5 THEN RAISE EXCEPTION 'A meaningful reason (at least 5 characters) is required to decline'; END IF;
    v_next := 'declined'; v_event := 'declined';
    UPDATE public.fulfillment_orders SET declined_at = now(), decline_reason = v_note WHERE id = v_order.id;
  ELSIF p_action = 'start_preparing' THEN
    IF v_order.fulfillment_status <> 'accepted' THEN RAISE EXCEPTION 'Only an accepted order can be prepared'; END IF;
    v_next := 'preparing'; v_event := 'preparing';
    UPDATE public.fulfillment_orders SET preparing_at = now() WHERE id = v_order.id;
  ELSIF p_action = 'mark_out_for_delivery' THEN
    IF v_order.fulfillment_status <> 'preparing' OR v_order.fulfillment_method NOT IN ('seller_delivery','third_party_simulation') THEN
      RAISE EXCEPTION 'Only a preparing delivery order can be dispatched';
    END IF;
    v_next := 'in_transit'; v_event := 'out_for_delivery';
    UPDATE public.fulfillment_orders SET dispatched_at = now() WHERE id = v_order.id;
  ELSIF p_action = 'mark_ready_for_pickup' THEN
    IF v_order.fulfillment_status <> 'preparing' OR v_order.fulfillment_method <> 'buyer_pickup' THEN
      RAISE EXCEPTION 'Only a preparing pickup order can be marked ready';
    END IF;
    v_next := 'ready_for_pickup'; v_event := 'ready_for_pickup';
    UPDATE public.fulfillment_orders SET dispatched_at = now() WHERE id = v_order.id;
  ELSIF p_action = 'mark_delivered' THEN
    IF v_order.fulfillment_status <> 'in_transit' OR v_order.fulfillment_method NOT IN ('seller_delivery','third_party_simulation') THEN
      RAISE EXCEPTION 'Only an in-transit delivery order can be marked delivered';
    END IF;
    v_next := 'awaiting_confirmation'; v_event := 'delivered';
    UPDATE public.fulfillment_orders SET delivered_at = now() WHERE id = v_order.id;
  ELSIF p_action = 'mark_handed_over' THEN
    IF v_order.fulfillment_status <> 'ready_for_pickup' OR v_order.fulfillment_method <> 'buyer_pickup' THEN
      RAISE EXCEPTION 'Only a ready pickup order can be handed over';
    END IF;
    v_next := 'awaiting_confirmation'; v_event := 'handed_over';
    UPDATE public.fulfillment_orders SET delivered_at = now() WHERE id = v_order.id;
  ELSIF p_action = 'record_cod_collection' THEN
    IF v_order.fulfillment_status <> 'awaiting_confirmation' THEN RAISE EXCEPTION 'COD balance can only be collected after delivery or handover'; END IF;
    IF v_order.is_legacy THEN RAISE EXCEPTION 'Legacy orders have no recorded simulated payment'; END IF;
    IF v_order.cod_collected_at IS NOT NULL THEN RAISE EXCEPTION 'The simulated COD balance was already collected'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.checkout_payments p WHERE p.buyer_id = v_order.buyer_id AND p.request_id = v_order.request_id AND p.payment_method = 'cod' AND p.status = 'down_payment_recorded') THEN
      RAISE EXCEPTION 'This order has no outstanding simulated COD balance';
    END IF;
    UPDATE public.fulfillment_orders SET cod_collected_at = now() WHERE id = v_order.id;
    -- The checkout-level balance is settled only when every COD seller order
    -- of the same checkout has recorded collection; allocations always sum
    -- exactly because per-order totals come from the same trusted quote.
    IF NOT EXISTS (SELECT 1 FROM public.fulfillment_orders o WHERE o.buyer_id = v_order.buyer_id AND o.request_id = v_order.request_id AND o.cod_collected_at IS NULL AND o.fulfillment_status NOT IN ('cancelled','declined')) THEN
      UPDATE public.checkout_payments SET outstanding_balance = 0 WHERE buyer_id = v_order.buyer_id AND request_id = v_order.request_id AND payment_method = 'cod';
    END IF;
    v_next := v_order.fulfillment_status; v_event := 'cod_collected';
  ELSE
    RAISE EXCEPTION 'Unknown order action';
  END IF;

  UPDATE public.fulfillment_orders SET fulfillment_status = v_next WHERE id = v_order.id RETURNING * INTO v_order;
  INSERT INTO public.fulfillment_order_events (fulfillment_order_id, event, actor_id, actor_role, note)
    VALUES (v_order.id, v_event, v_seller, 'seller', v_note);

  -- Simulated reversal for declined non-legacy orders (whole checkout declines
  -- only refund when every seller order of the checkout is terminal).
  IF p_action = 'decline' AND NOT v_order.is_legacy THEN
    PERFORM public.siklo_maybe_refund_checkout(v_order.buyer_id, v_order.request_id);
  END IF;
  RETURN v_order;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- Buyer cancellation / receipt confirmation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.buyer_order_action(p_order_id uuid, p_action text, p_reason text DEFAULT NULL)
RETURNS public.fulfillment_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_buyer uuid := auth.uid(); v_order public.fulfillment_orders%ROWTYPE; v_note text; v_event text;
BEGIN
  IF v_buyer IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' <> '3' THEN RAISE EXCEPTION 'Buyer authentication is required'; END IF;
  SELECT * INTO v_order FROM public.fulfillment_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.buyer_id <> v_buyer THEN RAISE EXCEPTION 'Order not found for this Buyer'; END IF;
  v_note := nullif(btrim(p_reason), '');

  IF p_action = 'cancel' THEN
    IF v_order.fulfillment_status NOT IN ('pending_acceptance','pending_coordination') THEN
      RAISE EXCEPTION 'Only an order pending Seller acceptance can be cancelled';
    END IF;
    IF v_note IS NULL OR length(v_note) < 5 THEN RAISE EXCEPTION 'A meaningful cancellation reason (at least 5 characters) is required'; END IF;
    UPDATE public.fulfillment_orders SET fulfillment_status = 'cancelled', cancelled_at = now(), cancellation_reason = v_note
      WHERE id = v_order.id RETURNING * INTO v_order;
    v_event := 'cancelled';
    IF NOT v_order.is_legacy THEN
      PERFORM public.siklo_maybe_refund_checkout(v_order.buyer_id, v_order.request_id);
    END IF;
  ELSIF p_action = 'confirm_receipt' THEN
    IF v_order.fulfillment_status <> 'awaiting_confirmation' THEN
      RAISE EXCEPTION 'Receipt can only be confirmed after delivery or handover';
    END IF;
    IF NOT v_order.is_legacy THEN
      IF EXISTS (SELECT 1 FROM public.checkout_payments p WHERE p.buyer_id = v_order.buyer_id AND p.request_id = v_order.request_id AND p.payment_method = 'cod')
         AND v_order.cod_collected_at IS NULL THEN
        RAISE EXCEPTION 'The Seller must record the simulated COD balance collection before completion';
      END IF;
      IF public.siklo_order_payment_state(v_order) NOT IN ('fully_paid') THEN
        RAISE EXCEPTION 'Simulated settlement is not complete for this order';
      END IF;
    END IF;
    UPDATE public.fulfillment_orders SET fulfillment_status = 'completed', completed_at = now()
      WHERE id = v_order.id RETURNING * INTO v_order;
    v_event := 'completed';
  ELSE
    RAISE EXCEPTION 'Unknown order action';
  END IF;

  INSERT INTO public.fulfillment_order_events (fulfillment_order_id, event, actor_id, actor_role, note)
    VALUES (v_order.id, v_event, v_buyer, 'buyer', v_note);
  RETURN v_order;
END;
$fn$;

-- Refund (simulated) once every seller order of a checkout is cancelled/declined.
CREATE OR REPLACE FUNCTION public.siklo_maybe_refund_checkout(p_buyer uuid, p_request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_payment public.checkout_payments%ROWTYPE;
BEGIN
  IF EXISTS (SELECT 1 FROM public.fulfillment_orders WHERE buyer_id = p_buyer AND request_id = p_request AND fulfillment_status NOT IN ('cancelled','declined')) THEN
    RETURN;
  END IF;
  SELECT * INTO v_payment FROM public.checkout_payments WHERE buyer_id = p_buyer AND request_id = p_request FOR UPDATE;
  IF NOT FOUND OR v_payment.paid_amount <= 0 OR v_payment.status IN ('voided','refunded') THEN RETURN; END IF;
  UPDATE public.checkout_payments SET status = 'refunded', refunded_at = now(), outstanding_balance = 0 WHERE id = v_payment.id;
  INSERT INTO public.fulfillment_order_events (fulfillment_order_id, event, actor_id, actor_role, note)
    SELECT id, 'payment_refunded', NULL, 'system', 'Simulated refund recorded. No real funds were involved.'
    FROM public.fulfillment_orders WHERE buyer_id = p_buyer AND request_id = p_request;
END;
$fn$;

REVOKE ALL ON FUNCTION public.siklo_maybe_refund_checkout(uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seller_order_action(uuid,text,text), public.buyer_order_action(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_order_action(uuid,text,text), public.buyer_order_action(uuid,text,text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Participant-scoped order detail (names, payment, timeline). Private destination
-- fields are already restricted by the fulfillment_orders participant policy.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_order_details(p_order_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_result jsonb := '[]'::jsonb; v_order public.fulfillment_orders%ROWTYPE; v_payment public.checkout_payments%ROWTYPE; v_events jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  FOR v_order IN SELECT * FROM public.fulfillment_orders WHERE id = ANY(p_order_ids) AND (buyer_id = v_uid OR seller_id = v_uid) LOOP
    SELECT * INTO v_payment FROM public.checkout_payments WHERE buyer_id = v_order.buyer_id AND request_id = v_order.request_id;
    SELECT coalesce(jsonb_agg(jsonb_build_object('event', e.event, 'actor_role', e.actor_role, 'note', e.note, 'created_at', e.created_at) ORDER BY e.created_at, e.id), '[]'::jsonb)
      INTO v_events FROM public.fulfillment_order_events e WHERE e.fulfillment_order_id = v_order.id;
    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'order_id', v_order.id,
      'buyer_name', coalesce(v_order.buyer_display_name, public.siklo_display_name(v_order.buyer_id)),
      'seller_name', coalesce(v_order.seller_display_name, public.siklo_display_name(v_order.seller_id)),
      'is_legacy', v_order.is_legacy,
      'payment', CASE WHEN v_payment.id IS NULL THEN NULL ELSE jsonb_build_object(
        'payment_method', v_payment.payment_method,
        'is_simulation', true,
        'total_amount', v_payment.total_amount,
        'required_initial_amount', v_payment.required_initial_amount,
        'paid_amount', v_payment.paid_amount,
        'outstanding_balance', v_payment.outstanding_balance,
        'payment_reference', CASE WHEN v_order.buyer_id = v_uid THEN v_payment.payment_reference ELSE NULL END,
        'status', public.siklo_order_payment_state(v_order),
        'paid_at', v_payment.paid_at, 'refunded_at', v_payment.refunded_at) END,
      'cod_collected_at', v_order.cod_collected_at,
      'events', v_events));
  END LOOP;
  RETURN v_result;
END;
$fn$;
REVOKE ALL ON FUNCTION public.get_order_details(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_details(uuid[]) TO authenticated;

COMMIT;