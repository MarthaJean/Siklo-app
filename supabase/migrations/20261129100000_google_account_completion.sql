-- Review and test against a current-schema isolated project before production use.
-- OAuth identities without an explicit public account type remain unassigned.
-- Existing trusted roles and email/password Buyer/Seller signups are preserved.

BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.roles WHERE id = 2 AND lower(title) = 'seller'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.roles WHERE id = 3 AND lower(title) IN ('user', 'buyer')
  ) THEN
    RAISE EXCEPTION 'Expected trusted Buyer and Seller roles are missing or changed';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid = 'auth.users'::pg_catalog.regclass
      AND t.tgname = 'enforce_public_signup_metadata'
      AND NOT t.tgisinternal
      AND t.tgfoid = 'public.enforce_public_signup_metadata()'::pg_catalog.regprocedure
  ) THEN
    RAISE EXCEPTION 'Expected trusted signup trigger is missing or changed';
  END IF;
END;
$preflight$;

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
  -- Ignore even an unexpected user_type field on a Google-created identity.
  IF new.raw_app_meta_data ->> 'provider' = 'google' THEN
    requested_type := NULL;
  END IF;
  IF requested_type NOT IN ('buyer', 'seller') THEN
    requested_type := NULL;
  END IF;

  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'role' - 'user_type';
  IF requested_type IS NOT NULL THEN
    new.raw_user_meta_data := new.raw_user_meta_data || pg_catalog.jsonb_build_object('user_type', requested_type);
  END IF;

  -- app_metadata is controlled by GoTrue/the trusted Admin API, never the public client.
  -- A missing account type (including a new Google identity) receives no role.
  IF coalesce(new.raw_app_meta_data ->> 'role', '') NOT IN ('1', '2', '3') THEN
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) - 'role';
    IF requested_type IS NOT NULL THEN
      assigned_role := CASE requested_type WHEN 'seller' THEN '2' ELSE '3' END;
      new.raw_app_meta_data := new.raw_app_meta_data || pg_catalog.jsonb_build_object('role', assigned_role);
    END IF;
  END IF;
  RETURN new;
END;
$$;

-- The existing auth.users BEFORE INSERT trigger continues to invoke this function.
-- No existing user row or account role is changed by this migration.

CREATE OR REPLACE FUNCTION public.complete_google_marketplace_account(
  requested_type text,
  requested_username text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_id uuid := auth.uid();
  account auth.users%ROWTYPE;
  account_type text := lower(btrim(coalesce(requested_type, '')));
  account_username text := btrim(coalesce(requested_username, ''));
  assigned_role integer;
BEGIN
  IF caller_id IS NULL OR auth.role() <> 'authenticated' THEN
    RAISE EXCEPTION 'An authenticated Google account is required' USING ERRCODE = '42501';
  END IF;
  IF account_type NOT IN ('buyer', 'seller') THEN
    RAISE EXCEPTION 'Choose Buyer or Seller' USING ERRCODE = '22023';
  END IF;
  IF account_username !~ '^[A-Za-z0-9_.-]{3,20}$'
     OR account_username ~ '[_.-]{2}'
     OR account_username ~ '^[_.-]'
     OR account_username ~ '[_.-]$' THEN
    RAISE EXCEPTION 'Enter a valid username' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO account FROM auth.users WHERE id = caller_id FOR UPDATE;
  IF NOT FOUND OR account.email_confirmed_at IS NULL
     OR coalesce(account.raw_app_meta_data ->> 'role', '') <> '' THEN
    RAISE EXCEPTION 'Account completion is unavailable' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.identities i
    WHERE i.user_id = caller_id AND i.provider = 'google'
  ) THEN
    RAISE EXCEPTION 'A verified Google identity is required' USING ERRCODE = '42501';
  END IF;

  -- Serialize completion requests so two new users cannot claim the same name.
  PERFORM pg_catalog.pg_advisory_xact_lock(20261129, 1);
  IF EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id <> caller_id
      AND lower(coalesce(nullif(u.raw_user_meta_data ->> 'username', ''),
                         u.raw_user_meta_data ->> 'full_name', '')) = lower(account_username)
  ) THEN
    RAISE EXCEPTION 'This username is already in use' USING ERRCODE = '23505';
  END IF;

  assigned_role := CASE account_type WHEN 'seller' THEN 2 ELSE 3 END;
  UPDATE auth.users u
  SET raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
                          || pg_catalog.jsonb_build_object('role', assigned_role),
      raw_user_meta_data = (coalesce(u.raw_user_meta_data, '{}'::jsonb) - 'role')
                           || pg_catalog.jsonb_build_object(
                             'user_type', account_type, 'username', account_username)
  WHERE u.id = caller_id
    AND coalesce(u.raw_app_meta_data ->> 'role', '') = '';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account completion is unavailable' USING ERRCODE = '42501';
  END IF;
  RETURN assigned_role;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_google_marketplace_account(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_google_marketplace_account(text, text) TO authenticated;

COMMIT;
