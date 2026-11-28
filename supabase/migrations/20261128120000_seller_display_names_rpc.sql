-- Minimal display-name lookup for checkout: returns only the public display
-- name of Sellers whose active listings the authenticated Buyer is quoting.
BEGIN;
CREATE OR REPLACE FUNCTION public.get_seller_display_names(p_seller_ids uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT coalesce(jsonb_agg(jsonb_build_object('seller_id', s.id, 'display_name', public.siklo_display_name(s.id))), '[]'::jsonb)
  FROM unnest(p_seller_ids) AS s(id)
  WHERE auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.listings l WHERE l.seller_id = s.id AND l.status = 'active');
$fn$;
REVOKE ALL ON FUNCTION public.get_seller_display_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_seller_display_names(uuid[]) TO authenticated;
COMMIT;