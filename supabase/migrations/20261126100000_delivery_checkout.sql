-- Forward-only delivery and server-authoritative checkout contract.
-- Do not apply to production until reviewed and explicitly approved.
BEGIN;

DO $preflight$
DECLARE
  unowned_active_listings bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'listings' AND c.relrowsecurity) THEN
    RAISE EXCEPTION 'Delivery checkout requires the reviewed listings RLS migration.';
  END IF;
  SELECT count(*) INTO unowned_active_listings
  FROM public.listings
  WHERE status = 'active' AND seller_id IS NULL;
  IF unowned_active_listings > 0 THEN
    RAISE EXCEPTION 'Delivery checkout requires seller ownership for active listings; % active listings have no seller_id', unowned_active_listings;
  END IF;
END;
$preflight$;

CREATE TABLE public.seller_delivery_settings (
  seller_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  seller_delivery_enabled boolean NOT NULL DEFAULT false,
  buyer_pickup_enabled boolean NOT NULL DEFAULT true,
  vehicle_type text NOT NULL DEFAULT 'none' CHECK (vehicle_type IN ('none', 'motorcycle', 'car', 'pickup', 'van', 'truck')),
  capacity_kg numeric(10,2) CHECK (capacity_kg IS NULL OR capacity_kg > 0),
  base_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK (base_fee >= 0),
  rate_per_km numeric(12,2) NOT NULL DEFAULT 0 CHECK (rate_per_km >= 0),
  max_distance_km numeric(10,2) CHECK (max_distance_km IS NULL OR max_distance_km > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Private. Never join this to public listing or locality views.
CREATE TABLE public.seller_dispatch_locations (
  seller_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  locality text NOT NULL CHECK (length(btrim(locality)) BETWEEN 1 AND 120),
  province text NOT NULL CHECK (length(btrim(province)) BETWEEN 1 AND 120),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Written only by a trusted routing adapter/service role. Missing cache = no route.
CREATE TABLE public.delivery_route_distances (
  dispatch_seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  destination_latitude double precision NOT NULL CHECK (destination_latitude BETWEEN -90 AND 90),
  destination_longitude double precision NOT NULL CHECK (destination_longitude BETWEEN -180 AND 180),
  road_distance_km numeric(10,3) NOT NULL CHECK (road_distance_km >= 0),
  provider text NOT NULL CHECK (length(btrim(provider)) > 0),
  routed_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz,
  PRIMARY KEY (dispatch_seller_id, destination_latitude, destination_longitude)
);

-- Internal comparison estimates only; these are not courier APIs or provider prices.
CREATE TABLE public.simulated_delivery_services (
  id text PRIMARY KEY, display_label text NOT NULL, vehicle_type text NOT NULL, capacity_kg numeric(10,2) NOT NULL CHECK (capacity_kg > 0),
  base_charge numeric(12,2) NOT NULL CHECK (base_charge >= 0), rate_per_km numeric(12,2) NOT NULL CHECK (rate_per_km >= 0), service_area_provinces text[]
);
INSERT INTO public.simulated_delivery_services (id,display_label,vehicle_type,capacity_kg,base_charge,rate_per_km) VALUES
  ('grabexpress_style','GrabExpress-style','motorcycle',20,45,12),('lalamove_style','Lalamove-style','cargo_vehicle',300,90,18),('transportify_style','Transportify-style','truck',1500,250,30);

CREATE TABLE public.fulfillment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), buyer_id uuid NOT NULL REFERENCES auth.users(id), seller_id uuid NOT NULL REFERENCES auth.users(id), request_id uuid NOT NULL,
  fulfillment_method text NOT NULL CHECK (fulfillment_method IN ('seller_delivery', 'third_party_simulation', 'buyer_pickup')),
  fulfillment_status text NOT NULL DEFAULT 'pending_coordination' CHECK (fulfillment_status IN ('pending_coordination', 'ready_for_pickup', 'in_transit', 'completed', 'cancelled')),
  courier_status text CHECK (courier_status IN ('unbooked', 'not_applicable')),
  destination_locality text, destination_province text, destination_latitude double precision, destination_longitude double precision, road_distance_km numeric(10,3),
  goods_subtotal numeric(12,2) NOT NULL CHECK (goods_subtotal >= 0), delivery_fee numeric(12,2) NOT NULL CHECK (delivery_fee >= 0), total_amount numeric(12,2) NOT NULL CHECK (total_amount >= 0), quotation_snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (buyer_id, request_id, seller_id),
  CHECK ((fulfillment_method = 'buyer_pickup' AND delivery_fee = 0 AND courier_status = 'not_applicable') OR fulfillment_method <> 'buyer_pickup')
);

CREATE TABLE public.fulfillment_order_items (
  fulfillment_order_id uuid NOT NULL REFERENCES public.fulfillment_orders(id) ON DELETE CASCADE, listing_id bigint NOT NULL REFERENCES public.listings(id), quantity integer NOT NULL CHECK (quantity > 0), unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0), PRIMARY KEY (fulfillment_order_id, listing_id)
);

-- Weight is deliberately optional; unknown cargo is not eligible for simulated courier quotes.
ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS estimated_weight_kg numeric(10,2) CHECK (estimated_weight_kg IS NULL OR estimated_weight_kg > 0);
-- The preceding listings remediation uses column privileges; permit Sellers to maintain this new cargo field.
GRANT UPDATE (estimated_weight_kg) ON public.listings TO authenticated;

ALTER TABLE public.seller_delivery_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_dispatch_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_route_distances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulated_delivery_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_order_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seller_delivery_settings, public.seller_dispatch_locations, public.delivery_route_distances, public.simulated_delivery_services, public.fulfillment_orders, public.fulfillment_order_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.seller_delivery_settings, public.seller_dispatch_locations TO authenticated;
GRANT SELECT ON public.fulfillment_orders, public.fulfillment_order_items TO authenticated;
CREATE POLICY seller_delivery_settings_owner ON public.seller_delivery_settings FOR ALL TO authenticated USING (seller_id = auth.uid() AND auth.jwt() -> 'app_metadata' ->> 'role' = '2') WITH CHECK (seller_id = auth.uid() AND auth.jwt() -> 'app_metadata' ->> 'role' = '2');
CREATE POLICY seller_dispatch_locations_owner ON public.seller_dispatch_locations FOR ALL TO authenticated USING (seller_id = auth.uid() AND auth.jwt() -> 'app_metadata' ->> 'role' = '2') WITH CHECK (seller_id = auth.uid() AND auth.jwt() -> 'app_metadata' ->> 'role' = '2');
CREATE POLICY fulfillment_orders_participants ON public.fulfillment_orders FOR SELECT TO authenticated USING (buyer_id = auth.uid() OR seller_id = auth.uid());
CREATE POLICY fulfillment_order_items_participants ON public.fulfillment_order_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.fulfillment_orders o WHERE o.id = fulfillment_order_id AND (o.buyer_id = auth.uid() OR o.seller_id = auth.uid())));

-- All monetary values and listing ownership are calculated in this function, never accepted from the browser.
CREATE OR REPLACE FUNCTION public.get_delivery_quote(p_destination jsonb, p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_buyer uuid := auth.uid(); v_lat double precision; v_lng double precision; v_seller record; v_service record; v_distance numeric; v_subtotal numeric; v_weight numeric; v_groups jsonb := '[]'::jsonb; v_options jsonb; v_lines jsonb;
BEGIN
  IF v_buyer IS NULL OR auth.jwt() -> 'app_metadata' ->> 'role' <> '3' THEN RAISE EXCEPTION 'Buyer authentication is required'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items)=0 OR nullif(btrim(p_destination->>'locality'),'') IS NULL OR nullif(btrim(p_destination->>'province'),'') IS NULL THEN RAISE EXCEPTION 'Destination and items are required'; END IF;
  BEGIN v_lat := nullif(p_destination->>'latitude','')::double precision; v_lng := nullif(p_destination->>'longitude','')::double precision; EXCEPTION WHEN others THEN RAISE EXCEPTION 'Destination coordinates are invalid'; END;
  IF (v_lat IS NULL) <> (v_lng IS NULL) OR (v_lat IS NOT NULL AND (v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180)) THEN RAISE EXCEPTION 'Destination coordinates are invalid'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) x(listing_id bigint, quantity integer) WHERE listing_id IS NULL OR quantity IS NULL OR quantity < 1) OR (SELECT count(*) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer)) <> (SELECT count(DISTINCT listing_id) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer)) THEN RAISE EXCEPTION 'Invalid checkout items'; END IF;
  IF (SELECT count(*) FROM jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) JOIN public.listings l ON l.id=x.listing_id JOIN auth.users u ON u.id=l.seller_id AND u.raw_app_meta_data->>'role'='2' WHERE l.status='active') <> jsonb_array_length(p_items) THEN RAISE EXCEPTION 'One or more listings are unavailable for checkout'; END IF;
  FOR v_seller IN SELECT l.seller_id,s.seller_delivery_enabled,s.buyer_pickup_enabled,s.vehicle_type,s.capacity_kg,s.base_fee,s.rate_per_km,s.max_distance_km FROM public.listings l JOIN jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) ON x.listing_id=l.id JOIN auth.users u ON u.id=l.seller_id AND u.raw_app_meta_data->>'role'='2' LEFT JOIN public.seller_delivery_settings s ON s.seller_id=l.seller_id WHERE l.status='active' GROUP BY l.seller_id,s.seller_delivery_enabled,s.buyer_pickup_enabled,s.vehicle_type,s.capacity_kg,s.base_fee,s.rate_per_km,s.max_distance_km LOOP
    SELECT sum(l.price*x.quantity),sum(coalesce(l.estimated_weight_kg,0)*x.quantity),jsonb_agg(jsonb_build_object('listing_id',l.id,'quantity',x.quantity,'unit_price',l.price)) INTO v_subtotal,v_weight,v_lines FROM public.listings l JOIN jsonb_to_recordset(p_items) x(listing_id bigint,quantity integer) ON x.listing_id=l.id WHERE l.seller_id=v_seller.seller_id;
    v_options := '[]'::jsonb; v_distance := NULL;
    IF v_lat IS NOT NULL THEN SELECT road_distance_km INTO v_distance FROM public.delivery_route_distances WHERE dispatch_seller_id=v_seller.seller_id AND destination_latitude=v_lat AND destination_longitude=v_lng AND (expires_at IS NULL OR expires_at>now()); END IF;
    IF coalesce(v_seller.buyer_pickup_enabled,true) THEN v_options := v_options || jsonb_build_array(jsonb_build_object('method','buyer_pickup','label','Buyer Pickup','fee',0,'status','available','courier_status','not_applicable')); END IF;
    IF v_distance IS NOT NULL AND coalesce(v_seller.seller_delivery_enabled,false) AND v_seller.vehicle_type <> 'none' AND (v_seller.max_distance_km IS NULL OR v_distance<=v_seller.max_distance_km) AND (v_seller.capacity_kg IS NULL OR v_weight<=v_seller.capacity_kg) THEN v_options := v_options || jsonb_build_array(jsonb_build_object('method','seller_delivery','label','Seller Delivery','fee',round(v_seller.base_fee+v_distance*v_seller.rate_per_km,2),'distance_km',v_distance,'status','available','vehicle_type',v_seller.vehicle_type)); END IF;
    IF v_distance IS NOT NULL AND v_weight>0 THEN FOR v_service IN SELECT * FROM public.simulated_delivery_services WHERE v_weight<=capacity_kg AND (service_area_provinces IS NULL OR p_destination->>'province'=ANY(service_area_provinces)) LOOP v_options := v_options || jsonb_build_array(jsonb_build_object('method','third_party_simulation','service',v_service.display_label,'label','Third-party simulation — ' || v_service.vehicle_type,'fee',round(v_service.base_charge+v_distance*v_service.rate_per_km,2),'distance_km',v_distance,'status','available','simulation',true,'courier_status','unbooked','capacity_kg',v_service.capacity_kg)); END LOOP; END IF;
    v_groups := v_groups || jsonb_build_array(jsonb_build_object('seller_id',v_seller.seller_id,'goods_subtotal',v_subtotal,'items',v_lines,'distance_available',v_distance IS NOT NULL,'distance_km',v_distance,'options',v_options));
  END LOOP;
  RETURN jsonb_build_object('seller_groups',v_groups,'routing_status',CASE WHEN v_lat IS NULL THEN 'coordinates_required' WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(v_groups) g WHERE (g->>'distance_available')::boolean) THEN 'available' ELSE 'unavailable' END);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.confirm_delivery_checkout(p_destination jsonb, p_items jsonb, p_selections jsonb, p_request_id uuid)
RETURNS SETOF public.fulfillment_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_quote jsonb; v_group jsonb; v_selection jsonb; v_option jsonb; v_order public.fulfillment_orders%ROWTYPE; v_buyer uuid := auth.uid();
BEGIN
  IF p_request_id IS NULL THEN RAISE EXCEPTION 'A checkout request id is required'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_buyer::text || p_request_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.fulfillment_orders WHERE buyer_id=v_buyer AND request_id=p_request_id) THEN RETURN QUERY SELECT * FROM public.fulfillment_orders WHERE buyer_id=v_buyer AND request_id=p_request_id ORDER BY created_at; RETURN; END IF;
  v_quote := public.get_delivery_quote(p_destination,p_items);
  IF jsonb_typeof(p_selections)<>'array' THEN RAISE EXCEPTION 'Delivery selections are required'; END IF;
  FOR v_group IN SELECT value FROM jsonb_array_elements(v_quote->'seller_groups') LOOP
    SELECT value INTO v_selection FROM jsonb_array_elements(p_selections) WHERE value->>'seller_id'=v_group->>'seller_id' LIMIT 1;
    IF v_selection IS NULL THEN RAISE EXCEPTION 'A delivery method is required for every seller'; END IF;
    SELECT value INTO v_option FROM jsonb_array_elements(v_group->'options') WHERE value->>'method'=v_selection->>'method' AND coalesce(value->>'service','')=coalesce(v_selection->>'service','') AND value->>'status'='available' LIMIT 1;
    IF v_option IS NULL THEN RAISE EXCEPTION 'Selected delivery option is no longer available'; END IF;
    INSERT INTO public.fulfillment_orders (buyer_id,seller_id,request_id,fulfillment_method,fulfillment_status,courier_status,destination_locality,destination_province,destination_latitude,destination_longitude,road_distance_km,goods_subtotal,delivery_fee,total_amount,quotation_snapshot)
    VALUES (v_buyer,(v_group->>'seller_id')::uuid,p_request_id,v_option->>'method',CASE WHEN v_option->>'method'='buyer_pickup' THEN 'ready_for_pickup' ELSE 'pending_coordination' END,coalesce(v_option->>'courier_status','unbooked'),p_destination->>'locality',p_destination->>'province',nullif(p_destination->>'latitude','')::double precision,nullif(p_destination->>'longitude','')::double precision,nullif(v_option->>'distance_km','')::numeric,(v_group->>'goods_subtotal')::numeric,(v_option->>'fee')::numeric,(v_group->>'goods_subtotal')::numeric+(v_option->>'fee')::numeric,jsonb_build_object('quote',v_group,'selected_option',v_option)) RETURNING * INTO v_order;
    INSERT INTO public.fulfillment_order_items (fulfillment_order_id,listing_id,quantity,unit_price) SELECT v_order.id,(x->>'listing_id')::bigint,(x->>'quantity')::integer,(x->>'unit_price')::numeric FROM jsonb_array_elements(v_group->'items') x;
    RETURN NEXT v_order;
  END LOOP;
END;
$fn$;
REVOKE ALL ON FUNCTION public.get_delivery_quote(jsonb,jsonb), public.confirm_delivery_checkout(jsonb,jsonb,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_delivery_quote(jsonb,jsonb), public.confirm_delivery_checkout(jsonb,jsonb,jsonb,uuid) TO authenticated;
COMMIT;
