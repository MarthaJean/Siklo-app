-- Atomic inventory management for existing Siklo listings and fulfillment orders.
-- Historical order items remain legacy_untracked: this migration never invents
-- or retroactively deducts inventory for orders placed before deployment.
BEGIN;

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS stock_on_hand numeric(12,3),
  ADD COLUMN IF NOT EXISTS stock_reserved numeric(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stock_sold numeric(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS measurement_unit text,
  ADD COLUMN IF NOT EXISTS stock_updated_at timestamptz;

ALTER TABLE public.listings
  ADD CONSTRAINT listings_stock_on_hand_nonnegative
    CHECK (stock_on_hand IS NULL OR stock_on_hand >= 0),
  ADD CONSTRAINT listings_stock_reserved_nonnegative
    CHECK (stock_reserved >= 0),
  ADD CONSTRAINT listings_stock_sold_nonnegative
    CHECK (stock_sold >= 0),
  ADD CONSTRAINT listings_reserved_within_on_hand
    CHECK (stock_on_hand IS NULL OR stock_reserved <= stock_on_hand),
  ADD CONSTRAINT listings_measurement_unit_supported
    CHECK (measurement_unit IS NULL OR measurement_unit IN (
      'piece', 'set', 'pack', 'kilogram', 'sack', 'bundle', 'liter', 'container', 'plant'
    ));

ALTER TABLE public.fulfillment_order_items
  ADD COLUMN IF NOT EXISTS inventory_state text NOT NULL DEFAULT 'legacy_untracked';

ALTER TABLE public.fulfillment_order_items
  ADD CONSTRAINT fulfillment_order_items_inventory_state_supported
    CHECK (inventory_state IN ('legacy_untracked', 'reserved', 'released', 'sold'));

-- Owner-authorized demonstration stock for the original 14 transferred
-- listings and listing 35. Quantities follow each product's actual material
-- or kit type; existing prices, descriptions, photos, and ownership are not
-- changed. Existing positive shipment weights are preserved.
WITH original_inventory(listing_id, product_hint, quantity, measurement_unit, fallback_weight_kg) AS (
  VALUES
    (11::bigint, 'Compost bin', 25::numeric, 'piece', 8.00::numeric),
    (12::bigint, 'Worm bin', 25::numeric, 'piece', 7.00::numeric),
    (13::bigint, 'Bokashi starter kit', 30::numeric, 'set', 3.00::numeric),
    (14::bigint, 'Collection bags', 50::numeric, 'pack', 1.00::numeric),
    (15::bigint, 'Bulk finished compost', 30::numeric, 'sack', 20.00::numeric),
    (19::bigint, 'Broom or broomsticks', 30::numeric, 'piece', 1.50::numeric),
    (20::bigint, 'Coconut biowaste', 30::numeric, 'sack', 12.00::numeric),
    (21::bigint, 'Potted ornamental plant', 25::numeric, 'plant', 4.00::numeric),
    (22::bigint, 'Wood shavings', 30::numeric, 'sack', 10.00::numeric),
    (23::bigint, 'E-waste material', 25::numeric, 'pack', 8.00::numeric),
    (24::bigint, 'Coconut shells or fiber', 30::numeric, 'sack', 12.00::numeric),
    (25::bigint, 'Rice hulls', 30::numeric, 'sack', 15.00::numeric),
    (26::bigint, 'Dried corn cobs', 30::numeric, 'sack', 8.00::numeric),
    (27::bigint, 'Coffee grounds', 30::numeric, 'sack', 5.00::numeric),
    (35::bigint, 'Existing Seller listing', 30::numeric, 'piece', 1.00::numeric)
)
UPDATE public.listings l
SET stock_on_hand = i.quantity,
    measurement_unit = i.measurement_unit,
    estimated_weight_kg = CASE
      WHEN l.estimated_weight_kg IS NULL OR l.estimated_weight_kg <= 0 THEN i.fallback_weight_kg
      ELSE l.estimated_weight_kg
    END,
    stock_updated_at = now()
FROM original_inventory i
WHERE l.id = i.listing_id;

-- These quantities and units are stated in the approved descriptions of the
-- 15 added agricultural demonstration listings. Shipment weights are restored
-- only if unexpectedly missing; historical orders are never used to infer stock.
WITH known_inventory(title, quantity, measurement_unit, fallback_weight_kg) AS (
  VALUES
    ('Rice Straw Bundles', 30::numeric, 'bundle', 8.00::numeric),
    ('Rice Bran By-product', 20::numeric, 'sack', 10.00::numeric),
    ('Coconut Coir Fiber', 25::numeric, 'sack', 8.00::numeric),
    ('Coco Peat Growing Medium', 20::numeric, 'sack', 15.00::numeric),
    ('Banana Peel Feedstock', 40::numeric, 'kilogram', 1.00::numeric),
    ('Chopped Banana Stems', 18::numeric, 'bundle', 12.00::numeric),
    ('Dried Corn Husks', 24::numeric, 'sack', 7.00::numeric),
    ('Sugarcane Bagasse', 20::numeric, 'sack', 10.00::numeric),
    ('Sorted Vegetable Scraps', 50::numeric, 'kilogram', 1.00::numeric),
    ('Mixed Fruit Peel Waste', 45::numeric, 'kilogram', 1.00::numeric),
    ('Untreated Wood Sawdust', 25::numeric, 'sack', 9.00::numeric),
    ('Dried Leaf Compost Browns', 30::numeric, 'sack', 6.00::numeric),
    ('Peanut Shells', 60::numeric, 'kilogram', 1.00::numeric),
    ('Used Mushroom Substrate', 18::numeric, 'sack', 20.00::numeric),
    ('Vermicast Soil Amendment', 20::numeric, 'sack', 10.00::numeric)
)
UPDATE public.listings l
SET stock_on_hand = i.quantity,
    measurement_unit = i.measurement_unit,
    estimated_weight_kg = CASE
      WHEN l.estimated_weight_kg IS NULL OR l.estimated_weight_kg <= 0 THEN i.fallback_weight_kg
      ELSE l.estimated_weight_kg
    END,
    stock_updated_at = now()
FROM known_inventory i
WHERE l.seller_id = 'fda02317-01fe-4ca2-b0a0-aa73f72ad321'::uuid
  AND l.title = i.title;

CREATE OR REPLACE FUNCTION public.siklo_listing_is_purchase_eligible(p_listing_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM public.listings l
    JOIN auth.users u
      ON u.id = l.seller_id
     AND u.raw_app_meta_data ->> 'role' IS NOT DISTINCT FROM '2'
    WHERE l.id = p_listing_id
      AND l.status = 'active'
      AND l.price IS NOT NULL
      AND l.price >= 0
      AND l.stock_on_hand IS NOT NULL
      AND l.measurement_unit IS NOT NULL
      AND l.estimated_weight_kg IS NOT NULL
      AND l.estimated_weight_kg > 0
      AND l.stock_on_hand - l.stock_reserved > 0
  );
$fn$;

REVOKE ALL ON FUNCTION public.siklo_listing_is_purchase_eligible(bigint)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_listing_purchase_eligibility(p_listing_ids bigint[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  IF coalesce(cardinality(p_listing_ids), 0) > 100 THEN RAISE EXCEPTION 'Too many listings requested'; END IF;

  WITH requested AS (
    SELECT DISTINCT requested_id AS listing_id
    FROM unnest(coalesce(p_listing_ids, ARRAY[]::bigint[])) requested_id
    WHERE requested_id IS NOT NULL
  ), evaluated AS (
    SELECT
      r.listing_id,
      public.siklo_listing_is_purchase_eligible(r.listing_id) AS is_eligible,
      CASE
        WHEN l.id IS NULL THEN 'listing_not_found'
        WHEN l.status IS DISTINCT FROM 'active' THEN 'listing_inactive'
        WHEN l.seller_id IS NULL OR u.raw_app_meta_data ->> 'role' IS DISTINCT FROM '2' THEN 'seller_not_eligible'
        WHEN l.price IS NULL OR l.price < 0 THEN 'price_unavailable'
        WHEN l.stock_on_hand IS NULL OR l.measurement_unit IS NULL THEN 'stock_setup_required'
        WHEN l.estimated_weight_kg IS NULL OR l.estimated_weight_kg <= 0 THEN 'shipment_weight_required'
        WHEN l.stock_on_hand - l.stock_reserved <= 0 THEN 'out_of_stock'
        ELSE 'eligible'
      END AS reason_code,
      CASE
        WHEN l.id IS NULL THEN 'This product no longer exists and cannot be purchased.'
        WHEN l.status IS DISTINCT FROM 'active' THEN 'This product is not currently active.'
        WHEN l.seller_id IS NULL OR u.raw_app_meta_data ->> 'role' IS DISTINCT FROM '2' THEN 'This product is not currently available for purchase.'
        WHEN l.price IS NULL OR l.price < 0 THEN 'This product does not have a valid price yet.'
        WHEN l.stock_on_hand IS NULL OR l.measurement_unit IS NULL THEN 'The Seller is still setting up stock for this product.'
        WHEN l.estimated_weight_kg IS NULL OR l.estimated_weight_kg <= 0 THEN 'Shipment weight is required before this product can be purchased.'
        WHEN l.stock_on_hand - l.stock_reserved <= 0 THEN 'This product is currently out of stock.'
        ELSE NULL
      END AS reason_message,
      CASE WHEN l.stock_on_hand IS NULL THEN NULL ELSE greatest(l.stock_on_hand - l.stock_reserved, 0) END AS available_quantity,
      coalesce(l.stock_reserved, 0) AS reserved_quantity,
      coalesce(l.stock_sold, 0) AS sold_quantity,
      l.measurement_unit
    FROM requested r
    LEFT JOIN public.listings l ON l.id = r.listing_id
    LEFT JOIN auth.users u ON u.id = l.seller_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'listing_id', listing_id,
    'is_eligible', is_eligible,
    'reason_code', reason_code,
    'reason_message', reason_message,
    'available_quantity', available_quantity,
    'reserved_quantity', reserved_quantity,
    'sold_quantity', sold_quantity,
    'measurement_unit', measurement_unit
  ) ORDER BY listing_id), '[]'::jsonb)
  INTO v_result
  FROM evaluated;

  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_listing_purchase_eligibility(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_listing_purchase_eligibility(bigint[]) TO authenticated;

-- Quotation remains read-only. It rejects quantities beyond current available
-- stock; checkout reservation is enforced again atomically by a trigger below.
CREATE OR REPLACE FUNCTION public.get_delivery_quote(p_destination jsonb, p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_buyer uuid := auth.uid(); v_lat double precision; v_lng double precision; v_seller record; v_service record;
  v_distance numeric; v_duration numeric; v_subtotal numeric; v_weight numeric;
  v_groups jsonb := '[]'::jsonb; v_options jsonb; v_lines jsonb;
BEGIN
  IF v_buyer IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' IS DISTINCT FROM '3' THEN RAISE EXCEPTION 'Buyer authentication is required'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items)=0 OR nullif(btrim(p_destination->>'locality'),'') IS NULL OR nullif(btrim(p_destination->>'province'),'') IS NULL THEN RAISE EXCEPTION 'Destination and items are required'; END IF;
  BEGIN v_lat := nullif(p_destination->>'latitude','')::double precision; v_lng := nullif(p_destination->>'longitude','')::double precision; EXCEPTION WHEN others THEN RAISE EXCEPTION 'Destination coordinates are invalid'; END;
  IF (v_lat IS NULL) <> (v_lng IS NULL) OR (v_lat IS NOT NULL AND (v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180)) THEN RAISE EXCEPTION 'Destination coordinates are invalid'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) x(listing_id bigint, quantity integer) WHERE listing_id IS NULL OR quantity IS NULL OR quantity < 1)
     OR (SELECT count(*) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer)) <> (SELECT count(DISTINCT listing_id) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer))
  THEN RAISE EXCEPTION 'Invalid checkout items'; END IF;
  IF (SELECT count(*) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) WHERE public.siklo_listing_is_purchase_eligible(x.listing_id)) <> jsonb_array_length(p_items) THEN RAISE EXCEPTION 'One or more listings are unavailable for checkout'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_items) x(listing_id bigint, quantity integer)
    JOIN public.listings l ON l.id = x.listing_id
    WHERE x.quantity > l.stock_on_hand - l.stock_reserved
  ) THEN RAISE EXCEPTION 'Requested quantity exceeds available stock for one or more products'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_items) x(listing_id bigint, quantity integer)
    JOIN public.listings l ON l.id = x.listing_id
    WHERE l.estimated_weight_kg IS NULL OR l.estimated_weight_kg <= 0
  ) THEN RAISE EXCEPTION 'Shipment weight is required for every checkout product'; END IF;

  FOR v_seller IN
    SELECT l.seller_id,s.seller_delivery_enabled,s.buyer_pickup_enabled,s.vehicle_type,s.capacity_kg,s.base_fee,s.rate_per_km,s.max_distance_km
    FROM public.listings l
    JOIN jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) ON x.listing_id=l.id
    JOIN auth.users u ON u.id=l.seller_id AND u.raw_app_meta_data->>'role' IS NOT DISTINCT FROM '2'
    LEFT JOIN public.seller_delivery_settings s ON s.seller_id=l.seller_id
    WHERE l.status='active' AND l.price IS NOT NULL AND l.price >= 0
    GROUP BY l.seller_id,s.seller_delivery_enabled,s.buyer_pickup_enabled,s.vehicle_type,s.capacity_kg,s.base_fee,s.rate_per_km,s.max_distance_km
    ORDER BY l.seller_id
  LOOP
    SELECT sum(l.price*x.quantity), sum(l.estimated_weight_kg*x.quantity),
      jsonb_agg(jsonb_build_object(
        'listing_id',l.id,'quantity',x.quantity,'unit_price',l.price,
        'available_quantity',greatest(l.stock_on_hand-l.stock_reserved,0),
        'measurement_unit',l.measurement_unit
      ) ORDER BY l.id)
    INTO v_subtotal,v_weight,v_lines
    FROM public.listings l
    JOIN jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) ON x.listing_id=l.id
    WHERE l.seller_id=v_seller.seller_id;

    v_options := '[]'::jsonb; v_distance := NULL; v_duration := NULL;
    IF v_lat IS NOT NULL THEN
      SELECT road_distance_km, road_duration_seconds INTO v_distance, v_duration
      FROM public.delivery_route_distances
      WHERE dispatch_seller_id=v_seller.seller_id AND destination_latitude=v_lat AND destination_longitude=v_lng
        AND (expires_at IS NULL OR expires_at>now());
    END IF;
    IF coalesce(v_seller.buyer_pickup_enabled,true) THEN
      v_options := v_options || jsonb_build_array(jsonb_build_object('method','buyer_pickup','label','Buyer Pickup','fee',0,'status','available','courier_status','not_applicable'));
    END IF;
    IF v_distance IS NOT NULL AND coalesce(v_seller.seller_delivery_enabled,false) AND v_seller.vehicle_type <> 'none'
       AND (v_seller.max_distance_km IS NULL OR v_distance<=v_seller.max_distance_km)
       AND (v_seller.capacity_kg IS NULL OR v_weight<=v_seller.capacity_kg) THEN
      v_options := v_options || jsonb_build_array(jsonb_build_object('method','seller_delivery','label','Seller Delivery','fee',round(v_seller.base_fee+v_distance*v_seller.rate_per_km,2),'distance_km',v_distance,'estimated_duration_minutes',CASE WHEN v_duration IS NULL THEN NULL ELSE round(v_duration/60) END,'status','available','vehicle_type',v_seller.vehicle_type));
    END IF;
    IF v_distance IS NOT NULL AND v_weight>0 THEN
      FOR v_service IN SELECT * FROM public.simulated_delivery_services WHERE v_weight<=capacity_kg AND (service_area_provinces IS NULL OR p_destination->>'province'=ANY(service_area_provinces)) LOOP
        v_options := v_options || jsonb_build_array(jsonb_build_object('method','third_party_simulation','service',v_service.display_label,'label','Third-party simulation - ' || v_service.vehicle_type,'fee',round(v_service.base_charge+v_distance*v_service.rate_per_km,2),'distance_km',v_distance,'estimated_duration_minutes',CASE WHEN v_duration IS NULL THEN NULL ELSE round(v_duration/60) END,'status','available','simulation',true,'courier_status','unbooked','capacity_kg',v_service.capacity_kg));
      END LOOP;
    END IF;
    v_groups := v_groups || jsonb_build_array(jsonb_build_object('seller_id',v_seller.seller_id,'goods_subtotal',v_subtotal,'items',v_lines,'distance_available',v_distance IS NOT NULL,'distance_km',v_distance,'options',v_options));
  END LOOP;
  RETURN jsonb_build_object('seller_groups',v_groups,'routing_status',CASE WHEN v_lat IS NULL THEN 'coordinates_required' WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(v_groups) g WHERE (g->>'distance_available')::boolean) THEN 'available' ELSE 'unavailable' END);
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_delivery_quote(jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_delivery_quote(jsonb,jsonb) TO authenticated;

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

CREATE OR REPLACE FUNCTION public.replenish_listing_inventory(p_listing_id bigint, p_quantity numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_seller uuid := auth.uid(); v_listing public.listings%ROWTYPE;
BEGIN
  IF v_seller IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Seller authentication is required'; END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity <> trunc(p_quantity) THEN RAISE EXCEPTION 'Replenishment quantity must be a whole number greater than zero'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.seller_terms_acceptances WHERE user_id=v_seller AND terms_version='v1.0') THEN RAISE EXCEPTION 'Seller Terms acceptance is required'; END IF;

  SELECT * INTO v_listing FROM public.listings WHERE id=p_listing_id FOR UPDATE;
  IF NOT FOUND OR v_listing.seller_id IS DISTINCT FROM v_seller THEN RAISE EXCEPTION 'Listing not found for this Seller'; END IF;
  IF v_listing.stock_on_hand IS NULL OR v_listing.measurement_unit IS NULL THEN RAISE EXCEPTION 'Configure the listing inventory before replenishing it'; END IF;
  UPDATE public.listings SET stock_on_hand=stock_on_hand+p_quantity, stock_updated_at=now()
  WHERE id=p_listing_id RETURNING * INTO v_listing;

  RETURN jsonb_build_object('listing_id',v_listing.id,'stock_on_hand',v_listing.stock_on_hand,
    'stock_reserved',v_listing.stock_reserved,'stock_sold',v_listing.stock_sold,
    'available_quantity',v_listing.stock_on_hand-v_listing.stock_reserved,
    'measurement_unit',v_listing.measurement_unit,'estimated_weight_kg',v_listing.estimated_weight_kg,
    'stock_updated_at',v_listing.stock_updated_at);
END;
$fn$;

REVOKE ALL ON FUNCTION public.set_listing_inventory(bigint,numeric,text,numeric),
  public.replenish_listing_inventory(bigint,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_listing_inventory(bigint,numeric,text,numeric),
  public.replenish_listing_inventory(bigint,numeric) TO authenticated;

-- New listings may provide their initial stock, unit, and per-unit shipment
-- weight. Reservation and sold counters remain server-only.
REVOKE INSERT, UPDATE ON public.listings FROM authenticated;
REVOKE UPDATE (stock_on_hand, stock_reserved, stock_sold, measurement_unit, stock_updated_at)
  ON public.listings FROM authenticated;
REVOKE INSERT (stock_reserved, stock_sold, stock_updated_at)
  ON public.listings FROM authenticated;
GRANT INSERT (stock_on_hand, measurement_unit, estimated_weight_kg) ON public.listings TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.fulfillment_order_items FROM authenticated;

CREATE OR REPLACE FUNCTION public.siklo_reserve_inserted_order_items()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_shortage text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM new_items ni
    JOIN public.fulfillment_orders o ON o.id=ni.fulfillment_order_id
    WHERE o.is_legacy IS FALSE
  ) THEN RETURN NULL; END IF;

  PERFORM l.id
  FROM public.listings l
  JOIN (
    SELECT ni.listing_id, sum(ni.quantity)::numeric AS quantity
    FROM new_items ni JOIN public.fulfillment_orders o ON o.id=ni.fulfillment_order_id
    WHERE o.is_legacy IS FALSE GROUP BY ni.listing_id
  ) requested ON requested.listing_id=l.id
  ORDER BY l.id
  FOR UPDATE OF l;

  SELECT string_agg(coalesce(l.title, 'Listing ' || l.id::text), ', ' ORDER BY l.id)
  INTO v_shortage
  FROM public.listings l
  JOIN (
    SELECT ni.listing_id, sum(ni.quantity)::numeric AS quantity
    FROM new_items ni JOIN public.fulfillment_orders o ON o.id=ni.fulfillment_order_id
    WHERE o.is_legacy IS FALSE GROUP BY ni.listing_id
  ) requested ON requested.listing_id=l.id
  WHERE l.status IS DISTINCT FROM 'active'
     OR l.price IS NULL OR l.price < 0
     OR l.stock_on_hand IS NULL OR l.measurement_unit IS NULL
     OR l.estimated_weight_kg IS NULL OR l.estimated_weight_kg <= 0
     OR NOT EXISTS (
       SELECT 1 FROM auth.users u
       WHERE u.id=l.seller_id
         AND u.raw_app_meta_data->>'role' IS NOT DISTINCT FROM '2'
     )
     OR l.stock_on_hand-l.stock_reserved < requested.quantity;

  IF v_shortage IS NOT NULL THEN
    RAISE EXCEPTION 'Insufficient available stock for: %', v_shortage;
  END IF;

  WITH requested AS (
    SELECT ni.listing_id, sum(ni.quantity)::numeric AS quantity
    FROM new_items ni JOIN public.fulfillment_orders o ON o.id=ni.fulfillment_order_id
    WHERE o.is_legacy IS FALSE GROUP BY ni.listing_id
  )
  UPDATE public.listings l
  SET stock_reserved=l.stock_reserved+requested.quantity, stock_updated_at=now()
  FROM requested WHERE l.id=requested.listing_id;

  UPDATE public.fulfillment_order_items oi
  SET inventory_state='reserved'
  FROM new_items ni JOIN public.fulfillment_orders o ON o.id=ni.fulfillment_order_id
  WHERE oi.fulfillment_order_id=ni.fulfillment_order_id AND oi.listing_id=ni.listing_id
    AND o.is_legacy IS FALSE AND oi.inventory_state='legacy_untracked';
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS reserve_inserted_order_items ON public.fulfillment_order_items;
CREATE TRIGGER reserve_inserted_order_items
AFTER INSERT ON public.fulfillment_order_items
REFERENCING NEW TABLE AS new_items
FOR EACH STATEMENT EXECUTE FUNCTION public.siklo_reserve_inserted_order_items();

CREATE OR REPLACE FUNCTION public.siklo_release_order_inventory(p_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_corrupt boolean;
BEGIN
  PERFORM l.id FROM public.listings l
  JOIN (SELECT listing_id,sum(quantity)::numeric quantity FROM public.fulfillment_order_items WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved' GROUP BY listing_id) r ON r.listing_id=l.id
  ORDER BY l.id FOR UPDATE OF l;
  SELECT EXISTS (
    SELECT 1 FROM public.listings l
    JOIN (SELECT listing_id,sum(quantity)::numeric quantity FROM public.fulfillment_order_items WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved' GROUP BY listing_id) r ON r.listing_id=l.id
    WHERE l.stock_reserved < r.quantity
  ) INTO v_corrupt;
  IF v_corrupt THEN RAISE EXCEPTION 'Inventory reservation is inconsistent for this order'; END IF;

  WITH released AS (
    SELECT listing_id,sum(quantity)::numeric quantity FROM public.fulfillment_order_items
    WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved' GROUP BY listing_id
  )
  UPDATE public.listings l SET stock_reserved=l.stock_reserved-released.quantity,stock_updated_at=now()
  FROM released WHERE l.id=released.listing_id;
  UPDATE public.fulfillment_order_items SET inventory_state='released'
  WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved';
END;
$fn$;

CREATE OR REPLACE FUNCTION public.siklo_finalize_order_inventory(p_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_corrupt boolean;
BEGIN
  PERFORM l.id FROM public.listings l
  JOIN (SELECT listing_id,sum(quantity)::numeric quantity FROM public.fulfillment_order_items WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved' GROUP BY listing_id) r ON r.listing_id=l.id
  ORDER BY l.id FOR UPDATE OF l;
  SELECT EXISTS (
    SELECT 1 FROM public.listings l
    JOIN (SELECT listing_id,sum(quantity)::numeric quantity FROM public.fulfillment_order_items WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved' GROUP BY listing_id) r ON r.listing_id=l.id
    WHERE l.stock_on_hand IS NULL OR l.stock_reserved < r.quantity OR l.stock_on_hand < r.quantity
  ) INTO v_corrupt;
  IF v_corrupt THEN RAISE EXCEPTION 'Inventory reservation is inconsistent for this order'; END IF;

  WITH sold AS (
    SELECT listing_id,sum(quantity)::numeric quantity FROM public.fulfillment_order_items
    WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved' GROUP BY listing_id
  )
  UPDATE public.listings l
  SET stock_on_hand=l.stock_on_hand-sold.quantity,
      stock_reserved=l.stock_reserved-sold.quantity,
      stock_sold=l.stock_sold+sold.quantity,
      stock_updated_at=now()
  FROM sold WHERE l.id=sold.listing_id;
  UPDATE public.fulfillment_order_items SET inventory_state='sold'
  WHERE fulfillment_order_id=p_order_id AND inventory_state='reserved';
END;
$fn$;

CREATE OR REPLACE FUNCTION public.siklo_apply_order_inventory_transition()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  IF NEW.fulfillment_status IN ('cancelled','declined')
     AND OLD.fulfillment_status NOT IN ('cancelled','declined') THEN
    PERFORM public.siklo_release_order_inventory(NEW.id);
  ELSIF NEW.fulfillment_status='completed' AND OLD.fulfillment_status IS DISTINCT FROM 'completed' THEN
    PERFORM public.siklo_finalize_order_inventory(NEW.id);
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS apply_order_inventory_transition ON public.fulfillment_orders;
CREATE TRIGGER apply_order_inventory_transition
AFTER UPDATE OF fulfillment_status ON public.fulfillment_orders
FOR EACH ROW EXECUTE FUNCTION public.siklo_apply_order_inventory_transition();

REVOKE ALL ON FUNCTION public.siklo_reserve_inserted_order_items(),
  public.siklo_release_order_inventory(uuid),
  public.siklo_finalize_order_inventory(uuid),
  public.siklo_apply_order_inventory_transition()
FROM PUBLIC, anon, authenticated;

DO $verification$
DECLARE
  v_seller_id constant uuid := 'fda02317-01fe-4ca2-b0a0-aa73f72ad321';
  v_original_ids constant bigint[] := ARRAY[11,12,13,14,15,19,20,21,22,23,24,25,26,27,35]::bigint[];
  v_demo_titles constant text[] := ARRAY[
    'Rice Straw Bundles',
    'Rice Bran By-product',
    'Coconut Coir Fiber',
    'Coco Peat Growing Medium',
    'Banana Peel Feedstock',
    'Chopped Banana Stems',
    'Dried Corn Husks',
    'Sugarcane Bagasse',
    'Sorted Vegetable Scraps',
    'Mixed Fruit Peel Waste',
    'Untreated Wood Sawdust',
    'Dried Leaf Compost Browns',
    'Peanut Shells',
    'Used Mushroom Substrate',
    'Vermicast Soil Amendment'
  ]::text[];
  v_count integer;
  v_invalid integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id=v_seller_id
      AND raw_app_meta_data->>'role' IS NOT DISTINCT FROM '2'
  ) THEN
    RAISE EXCEPTION 'Inventory migration aborted: the approved owner is not a Role-2 Seller.';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.listings l
  WHERE l.id=ANY(v_original_ids)
     OR (l.seller_id=v_seller_id AND l.title=ANY(v_demo_titles));
  IF v_count IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'Inventory migration aborted: expected 30 intended products, found %.', v_count;
  END IF;

  SELECT count(*) INTO v_invalid
  FROM public.listings l
  WHERE (l.id=ANY(v_original_ids) OR (l.seller_id=v_seller_id AND l.title=ANY(v_demo_titles)))
    AND (
      l.seller_id IS DISTINCT FROM v_seller_id
      OR l.status IS DISTINCT FROM 'active'
      OR l.price IS NULL OR l.price < 0
      OR l.stock_on_hand IS NULL OR l.stock_on_hand <= 0
      OR l.stock_reserved IS DISTINCT FROM 0
      OR l.stock_sold IS DISTINCT FROM 0
      OR l.measurement_unit IS NULL
      OR l.estimated_weight_kg IS NULL OR l.estimated_weight_kg <= 0
      OR public.siklo_listing_is_purchase_eligible(l.id) IS DISTINCT FROM true
    );
  IF v_invalid IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Inventory migration aborted: % intended products failed stock or purchase eligibility verification.', v_invalid;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.fulfillment_order_items
    WHERE inventory_state IS DISTINCT FROM 'legacy_untracked'
  ) THEN
    RAISE EXCEPTION 'Inventory migration aborted: historical order items were unexpectedly classified as current inventory.';
  END IF;

  IF pg_catalog.has_column_privilege('authenticated','public.listings','stock_on_hand','UPDATE')
     OR pg_catalog.has_column_privilege('authenticated','public.listings','stock_reserved','UPDATE')
     OR pg_catalog.has_column_privilege('authenticated','public.listings','stock_sold','UPDATE')
     OR pg_catalog.has_column_privilege('authenticated','public.listings','measurement_unit','UPDATE')
     OR pg_catalog.has_column_privilege('authenticated','public.fulfillment_order_items','inventory_state','UPDATE') THEN
    RAISE EXCEPTION 'Inventory migration aborted: authenticated users retain direct inventory-counter write privileges.';
  END IF;
END;
$verification$;

COMMIT;
