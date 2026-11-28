-- Fixes the settlement invariant: outstanding_balance tracks the UNCOLLECTED
-- portion (paid_amount + outstanding_balance = total only before settlement).
-- Also makes COD collection idempotent per order. Forward-only.
BEGIN;

ALTER TABLE public.checkout_payments DROP CONSTRAINT IF EXISTS checkout_payments_check1;
ALTER TABLE public.checkout_payments ADD CONSTRAINT checkout_payments_balance_consistent
  CHECK (outstanding_balance >= 0 AND outstanding_balance <= total_amount
         AND paid_amount <= total_amount
         AND (status IN ('pending_payment','voided')
              OR paid_amount = required_initial_amount
              OR (payment_method = 'cod' AND paid_amount = total_amount AND outstanding_balance = 0)));

-- Replace COD collection branch to settle paid_amount to full total when all
-- seller orders of the checkout have collected, keeping the invariant exact.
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
    -- Settle the checkout only when every non-terminal seller order collected.
    IF NOT EXISTS (SELECT 1 FROM public.fulfillment_orders o WHERE o.buyer_id = v_order.buyer_id AND o.request_id = v_order.request_id AND o.cod_collected_at IS NULL AND o.fulfillment_status NOT IN ('cancelled','declined')) THEN
      UPDATE public.checkout_payments SET paid_amount = total_amount, outstanding_balance = 0
        WHERE buyer_id = v_order.buyer_id AND request_id = v_order.request_id AND payment_method = 'cod';
    END IF;
    v_next := v_order.fulfillment_status; v_event := 'cod_collected';
  ELSE
    RAISE EXCEPTION 'Unknown order action';
  END IF;

  UPDATE public.fulfillment_orders SET fulfillment_status = v_next WHERE id = v_order.id RETURNING * INTO v_order;
  INSERT INTO public.fulfillment_order_events (fulfillment_order_id, event, actor_id, actor_role, note)
    VALUES (v_order.id, v_event, v_seller, 'seller', v_note);

  IF p_action = 'decline' AND NOT v_order.is_legacy THEN
    PERFORM public.siklo_maybe_refund_checkout(v_order.buyer_id, v_order.request_id);
  END IF;
  RETURN v_order;
END;
$fn$;

-- Refund keeps paid_amount as the historical simulated amount; balance zero.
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

REVOKE ALL ON FUNCTION public.seller_order_action(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seller_order_action(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.siklo_maybe_refund_checkout(uuid,uuid) FROM PUBLIC, anon, authenticated;

COMMIT;