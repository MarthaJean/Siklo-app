-- Adds verified driving-duration to the trusted routing cache and exposes it
-- through the authoritative delivery quotation. Forward-only.
-- Requires the reviewed delivery checkout migration (20261126100000).
BEGIN;

DO $duration_migration_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'delivery_route_distances'
  ) THEN
    RAISE EXCEPTION 'Delivery duration requires the reviewed delivery_route_distances table.';
  END IF;
END;
$duration_migration_guard$;

-- Estimated driving duration (seconds) from the routing provider, cached with the distance.
ALTER TABLE public.delivery_route_distances
  ADD COLUMN IF NOT EXISTS road_duration_seconds numeric(10,1)
    CHECK (road_duration_seconds IS NULL OR road_duration_seconds >= 0);

-- All monetary values, distances, durations, and listing ownership remain
-- calculated in this function, never accepted from the browser.
CREATE OR REPLACE FUNCTION public.get_delivery_quote(p_destination jsonb, p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_buyer uuid := auth.uid(); v_lat double precision; v_lng double precision; v_seller record; v_service record; v_distance numeric; v_duration numeric; v_subtotal numeric; v_weight numeric; v_groups jsonb := '[]'::jsonb; v_options jsonb; v_lines jsonb;
BEGIN
  IF v_buyer IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' <> '3' THEN RAISE EXCEPTION 'Buyer authentication is required'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items)=0 OR nullif(btrim(p_destination->>'locality'),'') IS NULL OR nullif(btrim(p_destination->>'province'),'') IS NULL THEN RAISE EXCEPTION 'Destination and items are required'; END IF;
  BEGIN v_lat := nullif(p_destination->>'latitude','')::double precision; v_lng := nullif(p_destination->>'longitude','')::double precision; EXCEPTION WHEN others THEN RAISE EXCEPTION 'Destination coordinates are invalid'; END;
  IF (v_lat IS NULL) <> (v_lng IS NULL) OR (v_lat IS NOT NULL AND (v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180)) THEN RAISE EXCEPTION 'Destination coordinates are invalid'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) x(listing_id bigint, quantity integer) WHERE listing_id IS NULL OR quantity IS NULL OR quantity < 1) OR (SELECT count(*) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer)) <> (SELECT count(DISTINCT listing_id) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer)) THEN RAISE EXCEPTION 'Invalid checkout items'; END IF;
  IF (SELECT count(*) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) JOIN public.listings l ON l.id=x.listing_id JOIN auth.users u ON u.id=l.seller_id AND u.raw_app_meta_data->>'role'='2' WHERE l.status='active') <> jsonb_array_length(p_items) THEN RAISE EXCEPTION 'One or more listings are unavailable for checkout'; END IF;
  FOR v_seller IN SELECT l.seller_id,s.seller_delivery_enabled,s.buyer_pickup_enabled,s.vehicle_type,s.capacity_kg,s.base_fee,s.rate_per_km,s.max_distance_km FROM public.listings l JOIN jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) ON x.listing_id=l.id JOIN auth.users u ON u.id=l.seller_id AND u.raw_app_meta_data->>'role'='2' LEFT JOIN public.seller_delivery_settings s ON s.seller_id=l.seller_id WHERE l.status='active' GROUP BY l.seller_id,s.seller_delivery_enabled,s.buyer_pickup_enabled,s.vehicle_type,s.capacity_kg,s.base_fee,s.rate_per_km,s.max_distance_km LOOP
    SELECT sum(l.price*x.quantity),sum(coalesce(l.estimated_weight_kg,0)*x.quantity),jsonb_agg(jsonb_build_object('listing_id',l.id,'quantity',x.quantity,'unit_price',l.price)) INTO v_subtotal,v_weight,v_lines FROM public.listings l JOIN jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) ON x.listing_id=l.id WHERE l.seller_id=v_seller.seller_id;
    v_options := '[]'::jsonb; v_distance := NULL; v_duration := NULL;
    IF v_lat IS NOT NULL THEN SELECT road_distance_km, road_duration_seconds INTO v_distance, v_duration FROM public.delivery_route_distances WHERE dispatch_seller_id=v_seller.seller_id AND destination_latitude=v_lat AND destination_longitude=v_lng AND (expires_at IS NULL OR expires_at>now()); END IF;
    IF coalesce(v_seller.buyer_pickup_enabled,true) THEN v_options := v_options || jsonb_build_array(jsonb_build_object('method','buyer_pickup','label','Buyer Pickup','fee',0,'status','available','courier_status','not_applicable')); END IF;
    IF v_distance IS NOT NULL AND coalesce(v_seller.seller_delivery_enabled,false) AND v_seller.vehicle_type <> 'none' AND (v_seller.max_distance_km IS NULL OR v_distance<=v_seller.max_distance_km) AND (v_seller.capacity_kg IS NULL OR v_weight<=v_seller.capacity_kg) THEN v_options := v_options || jsonb_build_array(jsonb_build_object('method','seller_delivery','label','Seller Delivery','fee',round(v_seller.base_fee+v_distance*v_seller.rate_per_km,2),'distance_km',v_distance,'estimated_duration_minutes',CASE WHEN v_duration IS NULL THEN NULL ELSE round(v_duration/60) END,'status','available','vehicle_type',v_seller.vehicle_type)); END IF;
    IF v_distance IS NOT NULL AND v_weight>0 THEN FOR v_service IN SELECT * FROM public.simulated_delivery_services WHERE v_weight<=capacity_kg AND (service_area_provinces IS NULL OR p_destination->>'province'=ANY(service_area_provinces)) LOOP v_options := v_options || jsonb_build_array(jsonb_build_object('method','third_party_simulation','service',v_service.display_label,'label','Third-party simulation — ' || v_service.vehicle_type,'fee',round(v_service.base_charge+v_distance*v_service.rate_per_km,2),'distance_km',v_distance,'estimated_duration_minutes',CASE WHEN v_duration IS NULL THEN NULL ELSE round(v_duration/60) END,'status','available','simulation',true,'courier_status','unbooked','capacity_kg',v_service.capacity_kg)); END LOOP; END IF;
    v_groups := v_groups || jsonb_build_array(jsonb_build_object('seller_id',v_seller.seller_id,'goods_subtotal',v_subtotal,'items',v_lines,'distance_available',v_distance IS NOT NULL,'distance_km',v_distance,'options',v_options));
  END LOOP;
  RETURN jsonb_build_object('seller_groups',v_groups,'routing_status',CASE WHEN v_lat IS NULL THEN 'coordinates_required' WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(v_groups) g WHERE (g->>'distance_available')::boolean) THEN 'available' ELSE 'unavailable' END);
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_delivery_quote(jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_delivery_quote(jsonb,jsonb) TO authenticated;

COMMIT;
