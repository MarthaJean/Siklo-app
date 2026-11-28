-- Safely updates only measurement unit and per-unit shipment weight.
-- Stock balances and protected counters are never accepted from the client.
BEGIN;

CREATE OR REPLACE FUNCTION public.update_listing_inventory_metadata(
  p_listing_id bigint,
  p_measurement_unit text,
  p_estimated_weight_kg numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_seller uuid := auth.uid();
  v_listing public.listings%ROWTYPE;
BEGIN
  IF v_seller IS NULL
     OR auth.jwt() -> 'app_metadata' ->> 'role' IS DISTINCT FROM '2' THEN
    RAISE EXCEPTION 'Seller authentication is required';
  END IF;

  IF p_measurement_unit IS NULL OR p_measurement_unit NOT IN (
    'piece', 'set', 'pack', 'kilogram', 'sack', 'bundle', 'liter', 'container', 'plant'
  ) THEN
    RAISE EXCEPTION 'A supported measurement unit is required';
  END IF;

  IF p_estimated_weight_kg IS NULL OR p_estimated_weight_kg <= 0 THEN
    RAISE EXCEPTION 'Shipment weight per unit must be greater than zero';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_terms_acceptances
    WHERE user_id=v_seller AND terms_version='v1.0'
  ) THEN
    RAISE EXCEPTION 'Seller Terms acceptance is required';
  END IF;

  SELECT * INTO v_listing
  FROM public.listings
  WHERE id=p_listing_id
  FOR UPDATE;

  IF NOT FOUND OR v_listing.seller_id IS DISTINCT FROM v_seller THEN
    RAISE EXCEPTION 'Listing not found for this Seller';
  END IF;

  IF v_listing.measurement_unit IS DISTINCT FROM p_measurement_unit
     AND v_listing.stock_reserved > 0 THEN
    RAISE EXCEPTION 'Measurement unit cannot be changed while stock is reserved for an active order';
  END IF;

  UPDATE public.listings
  SET measurement_unit=p_measurement_unit,
      estimated_weight_kg=p_estimated_weight_kg,
      stock_updated_at=now()
  WHERE id=p_listing_id
  RETURNING * INTO v_listing;

  RETURN jsonb_build_object(
    'listing_id',v_listing.id,
    'stock_on_hand',v_listing.stock_on_hand,
    'stock_reserved',v_listing.stock_reserved,
    'stock_sold',v_listing.stock_sold,
    'available_quantity',v_listing.stock_on_hand-v_listing.stock_reserved,
    'measurement_unit',v_listing.measurement_unit,
    'estimated_weight_kg',v_listing.estimated_weight_kg,
    'stock_updated_at',v_listing.stock_updated_at
  );
END;
$fn$;

-- set_listing_inventory (already applied) also writes measurement_unit, so it
-- must honour the same reserved-stock guard as the metadata-only RPC.
CREATE OR REPLACE FUNCTION public.set_listing_inventory(
  p_listing_id bigint,
  p_available_quantity numeric,
  p_measurement_unit text,
  p_estimated_weight_kg numeric
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_seller uuid := auth.uid(); v_listing public.listings%ROWTYPE;
BEGIN
  IF v_seller IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Seller authentication is required'; END IF;
  IF p_available_quantity IS NULL OR p_available_quantity < 0 OR p_available_quantity <> trunc(p_available_quantity) THEN RAISE EXCEPTION 'Available stock must be a whole number of zero or greater'; END IF;
  IF p_measurement_unit IS NULL OR p_measurement_unit NOT IN ('piece','set','pack','kilogram','sack','bundle','liter','container','plant') THEN RAISE EXCEPTION 'A supported measurement unit is required'; END IF;
  IF p_estimated_weight_kg IS NULL OR p_estimated_weight_kg <= 0 THEN RAISE EXCEPTION 'Shipment weight per unit must be greater than zero'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.seller_terms_acceptances WHERE user_id=v_seller AND terms_version='v1.0') THEN RAISE EXCEPTION 'Seller Terms acceptance is required'; END IF;

  SELECT * INTO v_listing FROM public.listings WHERE id=p_listing_id FOR UPDATE;
  IF NOT FOUND OR v_listing.seller_id IS DISTINCT FROM v_seller THEN RAISE EXCEPTION 'Listing not found for this Seller'; END IF;
  IF v_listing.measurement_unit IS DISTINCT FROM p_measurement_unit
     AND v_listing.stock_reserved > 0 THEN
    RAISE EXCEPTION 'Measurement unit cannot be changed while stock is reserved for an active order';
  END IF;
  UPDATE public.listings
  SET stock_on_hand = stock_reserved + p_available_quantity,
      measurement_unit = p_measurement_unit,
      estimated_weight_kg = p_estimated_weight_kg,
      stock_updated_at = now()
  WHERE id=p_listing_id RETURNING * INTO v_listing;

  RETURN jsonb_build_object('listing_id',v_listing.id,'stock_on_hand',v_listing.stock_on_hand,
    'stock_reserved',v_listing.stock_reserved,'stock_sold',v_listing.stock_sold,
    'available_quantity',v_listing.stock_on_hand-v_listing.stock_reserved,
    'measurement_unit',v_listing.measurement_unit,'estimated_weight_kg',v_listing.estimated_weight_kg,
    'stock_updated_at',v_listing.stock_updated_at);
END;
$fn$;

REVOKE ALL ON FUNCTION public.set_listing_inventory(bigint,numeric,text,numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_listing_inventory(bigint,numeric,text,numeric)
  TO authenticated;

REVOKE ALL ON FUNCTION public.update_listing_inventory_metadata(bigint,text,numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_listing_inventory_metadata(bigint,text,numeric)
  TO authenticated;

-- Confirm authenticated clients still cannot directly rewrite stock counters.
DO $verification$
BEGIN
  IF pg_catalog.has_column_privilege('authenticated','public.listings','stock_on_hand','UPDATE')
     OR pg_catalog.has_column_privilege('authenticated','public.listings','stock_reserved','UPDATE')
     OR pg_catalog.has_column_privilege('authenticated','public.listings','stock_sold','UPDATE') THEN
    RAISE EXCEPTION 'Inventory metadata migration aborted: direct stock-counter writes are still allowed.';
  END IF;
END;
$verification$;

COMMIT;
