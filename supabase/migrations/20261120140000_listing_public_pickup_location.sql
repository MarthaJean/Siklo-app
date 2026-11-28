-- DRAFT ONLY: do not apply until the listings authorization model is
-- repaired, reviewed, and explicitly approved.
--
-- Public pickup data is stored separately from listings so it cannot leak
-- through existing listing SELECT * queries. No private/device GPS column is
-- created. A location row is a Seller-approved public location; deleting it
-- revokes public display.
--
-- Version 20261120130000 is the required authorization gate and must be
-- reviewed and applied first. Do not apply 20261119100000 alongside it; that
-- broad RBAC migration has wider effects and is not part of this sequence.

BEGIN;

DO $location_migration_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'listings'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Refusing pickup-location migration: public.listings RLS must be enabled and verified first';
  END IF;

  IF has_table_privilege('anon', 'public.listings', 'INSERT')
    OR has_table_privilege('anon', 'public.listings', 'UPDATE')
    OR has_table_privilege('anon', 'public.listings', 'DELETE') THEN
    RAISE EXCEPTION 'Refusing pickup-location migration: anon listing write privileges must be removed first';
  END IF;
END;
$location_migration_guard$;

CREATE TABLE public.listing_public_pickup_locations (
  listing_id bigint PRIMARY KEY REFERENCES public.listings(id) ON DELETE CASCADE,
  pickup_locality text NOT NULL CHECK (btrim(pickup_locality) <> ''),
  pickup_locality_type text NOT NULL CHECK (pickup_locality_type IN ('city', 'municipality')),
  pickup_province text NOT NULL CHECK (btrim(pickup_province) <> ''),
  pickup_latitude double precision NOT NULL
    CHECK (pickup_latitude BETWEEN -90 AND 90)
    CHECK (round(pickup_latitude::numeric, 2) = pickup_latitude::numeric),
  pickup_longitude double precision NOT NULL
    CHECK (pickup_longitude BETWEEN -180 AND 180)
    CHECK (round(pickup_longitude::numeric, 2) = pickup_longitude::numeric),
  publicly_confirmed boolean NOT NULL DEFAULT false CHECK (publicly_confirmed),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.listing_public_pickup_locations IS
  'Seller-approved, approximate public pickup areas only. No private/device GPS is stored. Delete the row to revoke public display.';
COMMENT ON COLUMN public.listing_public_pickup_locations.pickup_latitude IS
  'Publicly displayed latitude rounded to at most two decimal places (approximately 1 km precision). Never raw device/home GPS.';
COMMENT ON COLUMN public.listing_public_pickup_locations.pickup_longitude IS
  'Publicly displayed longitude rounded to at most two decimal places (approximately 1 km precision). Never raw device/home GPS.';
COMMENT ON COLUMN public.listing_public_pickup_locations.publicly_confirmed IS
  'Must be explicitly set true by the Seller after confirming the approximate area may be shown to Buyers.';

CREATE FUNCTION public.set_listing_public_pickup_location_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER listing_public_pickup_location_updated_at
BEFORE UPDATE ON public.listing_public_pickup_locations
FOR EACH ROW
EXECUTE FUNCTION public.set_listing_public_pickup_location_updated_at();

REVOKE ALL PRIVILEGES ON TABLE public.listing_public_pickup_locations
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.listing_public_pickup_locations TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.listing_public_pickup_locations TO authenticated;

ALTER TABLE public.listing_public_pickup_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY listing_public_pickup_locations_public_read
ON public.listing_public_pickup_locations
FOR SELECT
TO anon, authenticated
USING (
  publicly_confirmed
  AND EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = listing_id
      AND l.status = 'active'
  )
);

CREATE POLICY listing_public_pickup_locations_seller_read_own
ON public.listing_public_pickup_locations
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = listing_id
      AND l.seller_id = (SELECT auth.uid())
  )
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listing_public_pickup_locations_seller_insert_own
ON public.listing_public_pickup_locations
FOR INSERT
TO authenticated
WITH CHECK (
  publicly_confirmed
  AND EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = listing_id
      AND l.seller_id = (SELECT auth.uid())
  )
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listing_public_pickup_locations_seller_update_own
ON public.listing_public_pickup_locations
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = listing_id
      AND l.seller_id = (SELECT auth.uid())
  )
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '2'
)
WITH CHECK (
  publicly_confirmed
  AND EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = listing_id
      AND l.seller_id = (SELECT auth.uid())
  )
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listing_public_pickup_locations_seller_delete_own
ON public.listing_public_pickup_locations
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = listing_id
      AND l.seller_id = (SELECT auth.uid())
  )
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listing_public_pickup_locations_admin_all
ON public.listing_public_pickup_locations
FOR ALL
TO authenticated
USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '1')
WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '1');

REVOKE ALL ON FUNCTION public.set_listing_public_pickup_location_updated_at()
  FROM PUBLIC, anon, authenticated;

COMMIT;

-- ROLLBACK (only after separately approved review):
-- BEGIN;
-- DROP TABLE public.listing_public_pickup_locations;
-- DROP FUNCTION public.set_listing_public_pickup_location_updated_at();
-- COMMIT;
