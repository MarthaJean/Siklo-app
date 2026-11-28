-- Forward-only self-service marketplace registration.
-- Do not replay historical RBAC migrations or mutate existing Auth users here.
-- Admin assignment remains exclusively a separately verified server-side action.
-- This trigger serves Supabase public signups only; it is not a role-management
-- interface for trusted Auth Admin API provisioning.

BEGIN;

DO $seller_role_preflight$
DECLARE
  role_title text;
BEGIN
  SELECT title
  INTO role_title
  FROM public.roles
  WHERE id = 2;

  IF FOUND AND lower(coalesce(role_title, '')) <> 'seller' THEN
    RAISE EXCEPTION 'Refusing Seller registration migration: role id 2 is already assigned to a different role';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.roles
    WHERE lower(coalesce(title, '')) = 'seller'
      AND id <> 2
  ) THEN
    RAISE EXCEPTION 'Refusing Seller registration migration: Seller title already exists under a different id';
  END IF;
END;
$seller_role_preflight$;

INSERT INTO public.roles (id, title)
VALUES (2, 'seller')
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.enforce_public_signup_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requested_type text;
  assigned_role text;
BEGIN
  requested_type := lower(coalesce(new.raw_user_meta_data ->> 'user_type', ''));

  IF requested_type NOT IN ('buyer', 'seller') THEN
    requested_type := 'buyer';
  END IF;

  assigned_role := CASE requested_type
    WHEN 'seller' THEN '2'
    ELSE '3'
  END;

  new.raw_user_meta_data :=
    (coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'role' - 'user_type')
    || pg_catalog.jsonb_build_object('user_type', requested_type);

  -- Public clients cannot set app_metadata. Preserve a role set by a trusted
  -- server-side Admin API; otherwise assign only the selected public role.
  IF new.raw_app_meta_data ->> 'role' IS NULL THEN
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || pg_catalog.jsonb_build_object('role', assigned_role);
  ELSIF new.raw_app_meta_data ->> 'role' NOT IN ('1', '2', '3') THEN
    new.raw_app_meta_data :=
      (new.raw_app_meta_data - 'role')
      || pg_catalog.jsonb_build_object('role', assigned_role);
  END IF;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS enforce_public_signup_metadata ON auth.users;
CREATE TRIGGER enforce_public_signup_metadata
BEFORE INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.enforce_public_signup_metadata();

COMMIT;

-- This migration intentionally does not backfill or alter existing accounts,
-- role-page mappings, listing rows, grants, policies, or unrelated tables.
-- Before deployment, reconcile existing Admin app_metadata claims against a
-- separately verified allowlist and authorize Seller role-page/listing policies.
