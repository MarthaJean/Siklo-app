-- Verified-purchase Buyer product ratings for SIKLO.
--
-- Integrity & Security Guarantees:
--   * Only authenticated Buyers (app_metadata.role = '3') with a completed
--     fulfillment_orders record containing the listing can insert or update a rating.
--   * Sellers cannot rate their own products and cannot edit or delete Buyer ratings.
--   * Enforces one active rating per (listing_id, buyer_id) at the database level.
--   * Public display uses privacy-safe RPCs returning only siklo_display_name(buyer_id),
--     never exposing emails, addresses, or private account metadata.
--   * Aggregate averages and distributions are computed over all ratings for a listing,
--     never over a paginated subset.
--
-- Do NOT apply to the hosted production project without explicit owner authorization.

BEGIN;

DO $ratings_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'listings' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Refusing ratings migration: public.listings RLS must be enabled first';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'fulfillment_orders' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Refusing ratings migration: public.fulfillment_orders RLS must be enabled first';
  END IF;
END;
$ratings_guard$;

CREATE TABLE IF NOT EXISTS public.product_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id bigint NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fulfillment_order_id uuid NOT NULL REFERENCES public.fulfillment_orders(id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR char_length(btrim(comment)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_ratings_one_per_buyer_listing UNIQUE (listing_id, buyer_id)
);

CREATE INDEX IF NOT EXISTS idx_product_ratings_listing_created
  ON public.product_ratings (listing_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_ratings_buyer
  ON public.product_ratings (buyer_id);

COMMENT ON TABLE public.product_ratings IS
  'Verified-purchase product ratings submitted by Buyers for completed fulfillment orders.';

-- Authoritative server-side purchase eligibility check.
CREATE OR REPLACE FUNCTION public.siklo_can_buyer_rate_listing(
  p_buyer_id uuid,
  p_listing_id bigint,
  p_order_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM public.fulfillment_orders o
    JOIN public.fulfillment_order_items oi
      ON oi.fulfillment_order_id = o.id
     AND oi.listing_id = p_listing_id
    JOIN public.listings l
      ON l.id = p_listing_id
    WHERE o.id = p_order_id
      AND o.buyer_id = p_buyer_id
      AND o.fulfillment_status = 'completed'
      AND l.seller_id IS DISTINCT FROM p_buyer_id
  );
$fn$;

REVOKE ALL ON FUNCTION public.siklo_can_buyer_rate_listing(uuid, bigint, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.siklo_can_buyer_rate_listing(uuid, bigint, uuid)
  TO authenticated;

-- Enforce immutability of ownership / purchase keys on update and normalize blank comments.
CREATE OR REPLACE FUNCTION public.siklo_product_ratings_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $fn$
BEGIN
  IF NEW.comment IS NOT NULL THEN
    NEW.comment := NULLIF(btrim(NEW.comment), '');
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.listing_id IS DISTINCT FROM OLD.listing_id
      OR NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
      OR NEW.fulfillment_order_id IS DISTINCT FROM OLD.fulfillment_order_id
    THEN
      RAISE EXCEPTION 'Cannot reassign listing, buyer, or verified order on an existing rating';
    END IF;
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_product_ratings_before_write ON public.product_ratings;
CREATE TRIGGER trg_product_ratings_before_write
BEFORE INSERT OR UPDATE ON public.product_ratings
FOR EACH ROW
EXECUTE FUNCTION public.siklo_product_ratings_before_write();

REVOKE ALL ON FUNCTION public.siklo_product_ratings_before_write()
  FROM PUBLIC, anon, authenticated;

-- Strict Row-Level Security
ALTER TABLE public.product_ratings ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.product_ratings
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.product_ratings TO authenticated;
GRANT DELETE ON TABLE public.product_ratings TO authenticated;

DROP POLICY IF EXISTS product_ratings_buyer_read_own ON public.product_ratings;
CREATE POLICY product_ratings_buyer_read_own
ON public.product_ratings
FOR SELECT
TO authenticated
USING (buyer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS product_ratings_seller_read_own_listings ON public.product_ratings;
CREATE POLICY product_ratings_seller_read_own_listings
ON public.product_ratings
FOR SELECT
TO authenticated
USING (
  (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '2'
  AND EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.id = listing_id
      AND l.seller_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS product_ratings_admin_read_all ON public.product_ratings;
CREATE POLICY product_ratings_admin_read_all
ON public.product_ratings
FOR SELECT
TO authenticated
USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '1');

DROP POLICY IF EXISTS product_ratings_buyer_insert ON public.product_ratings;
CREATE POLICY product_ratings_buyer_insert
ON public.product_ratings
FOR INSERT
TO authenticated
WITH CHECK (
  buyer_id = (SELECT auth.uid())
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '3'
  AND public.siklo_can_buyer_rate_listing(buyer_id, listing_id, fulfillment_order_id)
);

DROP POLICY IF EXISTS product_ratings_buyer_update ON public.product_ratings;
CREATE POLICY product_ratings_buyer_update
ON public.product_ratings
FOR UPDATE
TO authenticated
USING (
  buyer_id = (SELECT auth.uid())
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '3'
)
WITH CHECK (
  buyer_id = (SELECT auth.uid())
  AND (SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '3'
  AND public.siklo_can_buyer_rate_listing(buyer_id, listing_id, fulfillment_order_id)
);

-- Sellers cannot delete Buyer reviews; only Admin moderation can remove a rating.
DROP POLICY IF EXISTS product_ratings_admin_delete ON public.product_ratings;
CREATE POLICY product_ratings_admin_delete
ON public.product_ratings
FOR DELETE
TO authenticated
USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = '1');

-- Privacy-safe public aggregate retrieval across multiple listings.
CREATE OR REPLACE FUNCTION public.get_listing_rating_summaries(p_listing_ids bigint[])
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'listing_id', s.listing_id,
        'average_rating', round(s.avg_rating::numeric, 2)::double precision,
        'rating_count', s.rating_count,
        'distribution', jsonb_build_object(
          '1', s.c1,
          '2', s.c2,
          '3', s.c3,
          '4', s.c4,
          '5', s.c5
        )
      )
    ),
    '[]'::jsonb
  )
  FROM (
    SELECT
      r.listing_id,
      avg(r.rating) AS avg_rating,
      count(*)::int AS rating_count,
      count(*) FILTER (WHERE r.rating = 1)::int AS c1,
      count(*) FILTER (WHERE r.rating = 2)::int AS c2,
      count(*) FILTER (WHERE r.rating = 3)::int AS c3,
      count(*) FILTER (WHERE r.rating = 4)::int AS c4,
      count(*) FILTER (WHERE r.rating = 5)::int AS c5
    FROM public.product_ratings r
    WHERE r.listing_id = ANY(p_listing_ids)
    GROUP BY r.listing_id
  ) s;
$fn$;

REVOKE ALL ON FUNCTION public.get_listing_rating_summaries(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_listing_rating_summaries(bigint[]) TO anon, authenticated;

-- Privacy-safe product review details with authoritative full aggregate summary.
CREATE OR REPLACE FUNCTION public.get_listing_reviews(
  p_listing_id bigint,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  WITH stats AS (
    SELECT
      coalesce(round(avg(r.rating)::numeric, 2)::double precision, 0) AS average_rating,
      count(*)::int AS rating_count,
      count(*) FILTER (WHERE r.rating = 1)::int AS c1,
      count(*) FILTER (WHERE r.rating = 2)::int AS c2,
      count(*) FILTER (WHERE r.rating = 3)::int AS c3,
      count(*) FILTER (WHERE r.rating = 4)::int AS c4,
      count(*) FILTER (WHERE r.rating = 5)::int AS c5
    FROM public.product_ratings r
    WHERE r.listing_id = p_listing_id
  ),
  paged AS (
    SELECT
      r.id,
      r.listing_id,
      r.rating,
      r.comment,
      r.created_at,
      r.updated_at,
      coalesce(public.siklo_display_name(r.buyer_id), 'Verified Buyer') AS reviewer_name,
      (auth.uid() IS NOT NULL AND r.buyer_id = auth.uid()) AS is_own_review
    FROM public.product_ratings r
    WHERE r.listing_id = p_listing_id
    ORDER BY r.updated_at DESC, r.created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
    OFFSET greatest(0, coalesce(p_offset, 0))
  )
  SELECT jsonb_build_object(
    'summary', (
      SELECT jsonb_build_object(
        'listing_id', p_listing_id,
        'average_rating', st.average_rating,
        'rating_count', st.rating_count,
        'distribution', jsonb_build_object(
          '1', st.c1,
          '2', st.c2,
          '3', st.c3,
          '4', st.c4,
          '5', st.c5
        )
      )
      FROM stats st
    ),
    'reviews', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'listing_id', p.listing_id,
            'rating', p.rating,
            'comment', p.comment,
            'created_at', p.created_at,
            'updated_at', p.updated_at,
            'reviewer_name', p.reviewer_name,
            'verified_purchase', true,
            'is_own_review', p.is_own_review
          )
        )
        FROM paged p
      ),
      '[]'::jsonb
    )
  );
$fn$;

REVOKE ALL ON FUNCTION public.get_listing_reviews(bigint, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_listing_reviews(bigint, integer, integer) TO anon, authenticated;

COMMIT;

-- ROLLBACK (only after explicit owner authorization):
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.get_listing_reviews(bigint, integer, integer);
-- DROP FUNCTION IF EXISTS public.get_listing_rating_summaries(bigint[]);
-- DROP TRIGGER IF EXISTS trg_product_ratings_before_write ON public.product_ratings;
-- DROP FUNCTION IF EXISTS public.siklo_product_ratings_before_write();
-- DROP TABLE IF EXISTS public.product_ratings;
-- DROP FUNCTION IF EXISTS public.siklo_can_buyer_rate_listing(uuid, bigint, uuid);
-- COMMIT;
