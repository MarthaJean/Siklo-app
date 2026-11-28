-- Restore the column grants required by the Seller listing editor and create form.
-- Deployed audit on 2026-11-25: authenticated has SELECT and DELETE, but no
-- INSERT on seller_id/title or UPDATE on status/title. RLS remains enabled.
-- Apply only after the project owner approves a production permission change.
BEGIN;

DO $preflight$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.listings'::regclass)
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_policies
       WHERE schemaname = 'public' AND tablename = 'listings'
         AND policyname = 'listings_seller_insert_own' AND cmd = 'INSERT'
         AND with_check LIKE '%seller_id = auth.uid()%'
         AND with_check LIKE '%app_metadata%'
         AND with_check LIKE '%role%2%'
         AND with_check LIKE '%seller_terms_acceptances%'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_policies
       WHERE schemaname = 'public' AND tablename = 'listings'
         AND policyname = 'listings_seller_update_own' AND cmd = 'UPDATE'
         AND qual LIKE '%seller_id = auth.uid()%'
         AND qual LIKE '%app_metadata%'
         AND qual LIKE '%role%2%'
         AND qual LIKE '%seller_terms_acceptances%'
         AND with_check LIKE '%seller_id = auth.uid()%'
         AND with_check LIKE '%app_metadata%'
         AND with_check LIKE '%role%2%'
         AND with_check LIKE '%seller_terms_acceptances%'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_policies
       WHERE schemaname = 'public' AND tablename = 'listings'
         AND policyname = 'listings_admin_all' AND cmd = 'ALL'
         AND qual LIKE '%app_metadata%role%1%'
         AND with_check LIKE '%app_metadata%role%1%'
     )
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_policies
       WHERE schemaname = 'public' AND tablename = 'listings'
         AND cmd IN ('INSERT', 'UPDATE', 'ALL')
         AND policyname NOT IN (
           'listings_seller_insert_own',
           'listings_seller_update_own',
           'listings_admin_all'
         )
     ) THEN
    RAISE EXCEPTION 'Seller listing grants require the existing ownership/terms RLS policies';
  END IF;
END;
$preflight$;

GRANT INSERT (seller_id, title, type, description, price, quality, status, image_url)
  ON TABLE public.listings TO authenticated;
GRANT UPDATE (title, type, description, price, quality, status, image_url)
  ON TABLE public.listings TO authenticated;

DO $verify$
BEGIN
  IF NOT pg_catalog.has_column_privilege('authenticated', 'public.listings', 'seller_id', 'INSERT')
     OR NOT pg_catalog.has_column_privilege('authenticated', 'public.listings', 'title', 'INSERT')
     OR NOT pg_catalog.has_column_privilege('authenticated', 'public.listings', 'status', 'UPDATE')
     OR NOT pg_catalog.has_column_privilege('authenticated', 'public.listings', 'title', 'UPDATE')
     OR pg_catalog.has_table_privilege('authenticated', 'public.listings', 'UPDATE')
     OR pg_catalog.has_column_privilege('authenticated', 'public.listings', 'seller_id', 'UPDATE')
     OR pg_catalog.has_column_privilege('authenticated', 'public.listings', 'stock_on_hand', 'UPDATE')
     OR pg_catalog.has_column_privilege('authenticated', 'public.listings', 'stock_reserved', 'UPDATE')
     OR pg_catalog.has_column_privilege('authenticated', 'public.listings', 'stock_sold', 'UPDATE')
     OR pg_catalog.has_column_privilege('authenticated', 'public.listings', 'measurement_unit', 'UPDATE')
     OR pg_catalog.has_column_privilege('authenticated', 'public.listings', 'estimated_weight_kg', 'UPDATE')
     OR pg_catalog.has_column_privilege('anon', 'public.listings', 'status', 'UPDATE')
     OR pg_catalog.has_column_privilege('anon', 'public.listings', 'seller_id', 'INSERT') THEN
    RAISE EXCEPTION 'Listing grants do not match the intended column boundary';
  END IF;
END;
$verify$;

COMMIT;

-- If this specific grant must be reverted, remove only the columns added here:
-- REVOKE INSERT (seller_id, title, type, description, price, quality, status, image_url)
--   ON TABLE public.listings FROM authenticated;
-- REVOKE UPDATE (title, type, description, price, quality, status, image_url)
--   ON TABLE public.listings FROM authenticated;
