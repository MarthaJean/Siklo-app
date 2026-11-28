-- The Seller may remove an unreferenced listing. Referenced listings retain
-- their identifier and order relationships, but leave the active inventory.
-- Apply only after current-schema staging isolation and exact production approval.
BEGIN;

DO $preflight$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.listings'::regclass)
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies
       WHERE schemaname = 'public' AND tablename = 'listings'
         AND policyname = 'listings_seller_update_own' AND cmd = 'UPDATE'
         AND qual LIKE '%seller_id = auth.uid()%'
         AND qual LIKE '%app_metadata%'
         AND with_check LIKE '%seller_id = auth.uid()%')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies
       WHERE schemaname = 'public' AND tablename = 'listings'
         AND policyname = 'listings_public_read_active' AND cmd = 'SELECT'
         AND qual LIKE '%status = ''active''%')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'listings' AND column_name = 'stock_reserved')
     OR to_regclass('public.fulfillment_order_items') IS NULL
     OR to_regclass('public.transactions') IS NULL
     OR to_regclass('public.conversations') IS NULL THEN
    RAISE EXCEPTION 'Safe listing removal requires current Seller RLS, inventory, and order schema';
  END IF;
END;
$preflight$;

ALTER TABLE public.listings ADD COLUMN archived_at timestamptz;

CREATE FUNCTION public.prevent_archived_listing_reactivation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $fn$
BEGIN
  IF (OLD.archived_at IS NOT NULL AND NEW.archived_at IS DISTINCT FROM OLD.archived_at)
     OR (NEW.archived_at IS NOT NULL AND NEW.status IS DISTINCT FROM 'inactive') THEN
    RAISE EXCEPTION 'Archived listings cannot be reactivated or unarchived';
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE TRIGGER prevent_archived_listing_reactivation
BEFORE UPDATE ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.prevent_archived_listing_reactivation();

CREATE FUNCTION public.remove_seller_listing(p_listing_id bigint, p_preview boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_listing public.listings%ROWTYPE;
  v_protected boolean;
BEGIN
  IF auth.uid() IS NULL OR (auth.jwt() -> 'app_metadata' ->> 'role') IS DISTINCT FROM '2' THEN
    RAISE EXCEPTION 'Seller authorization is required' USING ERRCODE = '42501';
  END IF;
  IF p_listing_id IS NULL THEN
    RAISE EXCEPTION 'A listing is required' USING ERRCODE = '22023';
  END IF;

  -- FOR UPDATE serializes this decision with order item FK locks and stock
  -- reservations; the preview is advisory and the final call decides again.
  SELECT * INTO v_listing FROM public.listings WHERE id = p_listing_id FOR UPDATE;
  IF NOT FOUND OR v_listing.seller_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Listing is unavailable to this Seller' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.seller_terms_acceptances
    WHERE user_id = auth.uid() AND terms_version = 'v1.0') THEN
    RAISE EXCEPTION 'Seller terms acceptance is required' USING ERRCODE = '42501';
  END IF;

  IF v_listing.archived_at IS NOT NULL THEN RETURN 'archived'; END IF;

  SELECT EXISTS (SELECT 1 FROM public.fulfillment_order_items WHERE listing_id = p_listing_id)
    OR EXISTS (SELECT 1 FROM public.transactions WHERE listing_id = p_listing_id)
    OR EXISTS (SELECT 1 FROM public.conversations WHERE listing_context_id = p_listing_id)
    OR coalesce(v_listing.stock_reserved, 0) > 0
  INTO v_protected;

  IF p_preview THEN RETURN CASE WHEN v_protected THEN 'archive' ELSE 'delete' END; END IF;
  IF v_protected THEN
    UPDATE public.listings SET status = 'inactive', archived_at = now() WHERE id = p_listing_id;
    RETURN 'archived';
  END IF;

  BEGIN
    DELETE FROM public.listings WHERE id = p_listing_id;
    RETURN 'deleted';
  EXCEPTION WHEN foreign_key_violation THEN
    -- An additional protected FK also keeps its target and history intact.
    UPDATE public.listings SET status = 'inactive', archived_at = now() WHERE id = p_listing_id;
    RETURN 'archived';
  END;
END;
$fn$;

REVOKE ALL ON FUNCTION public.remove_seller_listing(bigint, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_seller_listing(bigint, boolean) TO authenticated;
REVOKE DELETE ON TABLE public.listings FROM authenticated;

-- No direct client grant on archived_at. Existing marketplace eligibility and
-- order reservation paths require status = 'active'; archive sets inactive.
COMMIT;
