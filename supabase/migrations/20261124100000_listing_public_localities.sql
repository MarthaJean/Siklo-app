-- Forward-only locality discovery contract. This table contains no coordinates
-- or device GPS. Do not apply to any hosted project without explicit approval.

BEGIN;

DO $locality_migration_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'listings'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Refusing locality migration: public.listings RLS must be enabled and verified first';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.roles WHERE id = 2 AND lower(title) = 'seller'
  ) THEN
    RAISE EXCEPTION 'Refusing locality migration: the verified Seller role (id 2) is required';
  END IF;
END;
$locality_migration_guard$;

CREATE TABLE public.marketplace_locality_registry (
  locality text NOT NULL,
  locality_type text NOT NULL
    CHECK (locality_type IN ('city', 'municipality')),
  province text NOT NULL,
  PRIMARY KEY (locality, locality_type, province)
);

INSERT INTO public.marketplace_locality_registry
  (locality, locality_type, province)
VALUES
  ('Butuan City', 'city', 'Agusan del Norte'),
  ('Cabadbaran City', 'city', 'Agusan del Norte'),
  ('Bayugan City', 'city', 'Agusan del Sur');

ALTER TABLE public.marketplace_locality_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.marketplace_locality_registry
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.marketplace_locality_registry TO anon, authenticated;

CREATE POLICY marketplace_locality_registry_public_read
ON public.marketplace_locality_registry
FOR SELECT
TO anon, authenticated
USING (true);

COMMENT ON TABLE public.marketplace_locality_registry IS
  'Curated locality choices eligible for public marketplace discovery. Add new localities through a reviewed migration.';

CREATE TABLE public.listing_public_localities (
  listing_id bigint PRIMARY KEY
    REFERENCES public.listings(id) ON DELETE CASCADE,
  pickup_locality text NOT NULL
    CHECK (length(btrim(pickup_locality)) BETWEEN 1 AND 120),
  pickup_locality_type text NOT NULL
    CHECK (pickup_locality_type IN ('city', 'municipality')),
  pickup_province text NOT NULL
    CHECK (length(btrim(pickup_province)) BETWEEN 1 AND 120),
  publicly_confirmed boolean NOT NULL DEFAULT false
    CHECK (publicly_confirmed),
  FOREIGN KEY (pickup_locality, pickup_locality_type, pickup_province)
    REFERENCES public.marketplace_locality_registry
      (locality, locality_type, province),
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.listing_public_localities IS
  'Seller-consented city/municipality and province for an active listing. Contains no seller GPS or coordinates; delete the row to revoke public display.';

REVOKE ALL PRIVILEGES ON TABLE public.listing_public_localities
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.listing_public_localities TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.listing_public_localities
  TO authenticated;

ALTER TABLE public.listing_public_localities ENABLE ROW LEVEL SECURITY;

CREATE POLICY listing_public_localities_public_read
ON public.listing_public_localities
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

CREATE POLICY listing_public_localities_seller_read_own
ON public.listing_public_localities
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

CREATE POLICY listing_public_localities_seller_insert_own
ON public.listing_public_localities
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

CREATE POLICY listing_public_localities_seller_update_own
ON public.listing_public_localities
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

CREATE POLICY listing_public_localities_seller_delete_own
ON public.listing_public_localities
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

CREATE POLICY listing_public_localities_admin_all
ON public.listing_public_localities
FOR ALL
TO authenticated
USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '1')
WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '1');

COMMIT;
