-- DRAFT ONLY: owner review and controlled staging validation required.
-- This migration is intentionally limited to public.listings. It must not be
-- applied until Seller role/claim reconciliation is complete, so existing
-- Sellers are not locked out when RLS is enabled.
--
-- Preconditions enforced below:
--   * Seller role id 2 exists.
--   * Existing listing owners already have app_metadata.role = 2 or admin 1.
--   * No unreviewed listing policies exist (permissive policies combine with OR).
--     The six known policy names from the local Phase 1 draft are explicitly
--     replaced below; any other policy name stops execution.
--
-- It does not modify auth.users, marketplace rows, other tables, role-page
-- mappings, application code, or the pickup-location draft.
--
-- The 20261119100000 broad Seller/RLS migration is not part of this deployment
-- sequence; do not apply it alongside this narrowly scoped listing correction.
-- This correction must be reviewed against a fresh catalog snapshot and
-- approved role/owner reconciliation before execution.

BEGIN;

DO $listings_security_preflight$
DECLARE
  unaligned_owner_count bigint;
  unowned_listing_count bigint;
  listing_id_sequence text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.roles WHERE id = 2 AND title = 'seller') THEN
    RAISE EXCEPTION 'Refusing listings RLS remediation: verified Seller role id 2 is missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'listings'
      AND policyname NOT IN (
        'listings_public_read_active',
        'listings_seller_read_own',
        'listings_seller_insert_own',
        'listings_seller_update_own',
        'listings_seller_delete_own',
        'listings_admin_all'
      )
  ) THEN
    RAISE EXCEPTION 'Refusing listings RLS remediation: unrecognized listing policies require review';
  END IF;

  listing_id_sequence := pg_get_serial_sequence('public.listings', 'id');
  IF listing_id_sequence IS NULL OR listing_id_sequence <> 'public.listings_id_seq' THEN
    RAISE EXCEPTION 'Refusing listings RLS remediation: verify the actual id default/sequence before granting sequence access';
  END IF;

  SELECT count(*)
  INTO unaligned_owner_count
  FROM public.listings l
  JOIN auth.users u ON u.id = l.seller_id
  WHERE coalesce(u.raw_app_meta_data->>'role', '') NOT IN ('1', '2');

  IF unaligned_owner_count > 0 THEN
    RAISE EXCEPTION 'Refusing listings RLS remediation: existing listing owners need reviewed Seller/Admin role reconciliation';
  END IF;

  SELECT count(*)
  INTO unowned_listing_count
  FROM public.listings
  WHERE seller_id IS NULL;

  IF unowned_listing_count > 0 THEN
    RAISE EXCEPTION 'Refusing listings RLS remediation: ownerless listings need an explicit access/ownership decision';
  END IF;
END;
$listings_security_preflight$;

-- Remove both table-wide and existing column-level privileges before adding
-- back only the operations needed by marketplace clients.
REVOKE ALL PRIVILEGES ON TABLE public.listings FROM PUBLIC, anon, authenticated;
REVOKE SELECT (id, created_at, seller_id, title, type, description, price, quality, status, image_url),
       INSERT (id, created_at, seller_id, title, type, description, price, quality, status, image_url),
       UPDATE (id, created_at, seller_id, title, type, description, price, quality, status, image_url),
       REFERENCES (id, created_at, seller_id, title, type, description, price, quality, status, image_url)
  ON TABLE public.listings FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON SEQUENCE public.listings_id_seq FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.listings TO anon, authenticated;
GRANT INSERT (seller_id, title, type, description, price, quality, status, image_url)
  ON TABLE public.listings TO authenticated;
GRANT UPDATE (title, type, description, price, quality, status, image_url)
  ON TABLE public.listings TO authenticated;
GRANT DELETE ON TABLE public.listings TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.listings_id_seq TO authenticated;

ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;

-- Replace only the exact policy names used by the local Phase 1 draft. Unknown
-- policies are rejected by preflight to avoid permissive-policy OR bypasses.
DROP POLICY IF EXISTS listings_public_read_active ON public.listings;
DROP POLICY IF EXISTS listings_seller_read_own ON public.listings;
DROP POLICY IF EXISTS listings_seller_insert_own ON public.listings;
DROP POLICY IF EXISTS listings_seller_update_own ON public.listings;
DROP POLICY IF EXISTS listings_seller_delete_own ON public.listings;
DROP POLICY IF EXISTS listings_admin_all ON public.listings;

CREATE POLICY listings_public_read_active
ON public.listings
FOR SELECT
TO anon, authenticated
USING (status = 'active');

CREATE POLICY listings_seller_read_own
ON public.listings
FOR SELECT
TO authenticated
USING (
  seller_id = auth.uid()
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listings_seller_insert_own
ON public.listings
FOR INSERT
TO authenticated
WITH CHECK (
  seller_id = auth.uid()
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listings_seller_update_own
ON public.listings
FOR UPDATE
TO authenticated
USING (
  seller_id = auth.uid()
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
)
WITH CHECK (
  seller_id = auth.uid()
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listings_seller_delete_own
ON public.listings
FOR DELETE
TO authenticated
USING (
  seller_id = auth.uid()
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = '2'
);

CREATE POLICY listings_admin_all
ON public.listings
FOR ALL
TO authenticated
USING ((auth.jwt() -> 'app_metadata' ->> 'role') = '1')
WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = '1');

COMMIT;

-- ROLLBACK OUTLINE (separate reviewed operation; not automatic):
--   1. Disable or roll back dependent application changes first.
--   2. Drop the six listings_* policies created above.
--   3. ALTER TABLE public.listings DISABLE ROW LEVEL SECURITY.
--   4. Revoke the grants above and restore only the exact prior grants captured
--      in a protected pre-change privilege snapshot. Do not restore broad anon
--      or authenticated writes as a shortcut; that would reintroduce this risk.
--   5. Do not modify/rollback Seller role metadata in this migration. Role and
--      signup-trigger rollback, if ever approved, is a separately planned
--      operation requiring a protected metadata snapshot.
