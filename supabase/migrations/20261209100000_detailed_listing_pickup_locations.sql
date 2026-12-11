-- Narrowly scoped, backward-compatible extension of public.listing_public_localities
-- to support detailed Seller-approved public pickup locations (barangay, purok/sitio,
-- street, farm/warehouse/pickup point name, landmark, pickup instructions, and
-- optional Seller-confirmed public map coordinates).
--
-- Privacy boundary:
--   * Stores ONLY Seller-confirmed public pickup information (publicly_confirmed = true).
--   * Does NOT modify public.seller_dispatch_locations (private dispatch coordinates)
--     or Seller account profiles.
--   * Existing locality-only rows remain valid with NULL detailed fields and
--     location_precision = 'locality'.
--
-- Do NOT apply to the hosted production project without explicit owner authorization.

BEGIN;

DO $detailed_location_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'listing_public_localities'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Refusing detailed location migration: public.listing_public_localities with RLS must exist first';
  END IF;
END;
$detailed_location_guard$;

-- Allow any valid Philippine city/municipality + province (PSGC hierarchy), not only
-- the 3 initial curated cities, while keeping marketplace_locality_registry intact.
DO $drop_curated_fk$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_class ref_rel ON ref_rel.oid = con.confrelid
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'listing_public_localities'
      AND con.contype = 'f'
      AND ref_rel.relname = 'marketplace_locality_registry'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.listing_public_localities DROP CONSTRAINT %I',
      v_constraint_name
    );
  END LOOP;
END;
$drop_curated_fk$;

ALTER TABLE public.listing_public_localities
  ADD COLUMN IF NOT EXISTS pickup_barangay text,
  ADD COLUMN IF NOT EXISTS pickup_purok_sitio text,
  ADD COLUMN IF NOT EXISTS pickup_street text,
  ADD COLUMN IF NOT EXISTS pickup_place_name text,
  ADD COLUMN IF NOT EXISTS pickup_landmark text,
  ADD COLUMN IF NOT EXISTS pickup_instructions text,
  ADD COLUMN IF NOT EXISTS pickup_latitude double precision,
  ADD COLUMN IF NOT EXISTS pickup_longitude double precision,
  ADD COLUMN IF NOT EXISTS location_precision text NOT NULL DEFAULT 'locality',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $add_detailed_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_barangay_len'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_barangay_len
      CHECK (pickup_barangay IS NULL OR length(btrim(pickup_barangay)) BETWEEN 1 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_purok_len'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_purok_len
      CHECK (pickup_purok_sitio IS NULL OR length(btrim(pickup_purok_sitio)) BETWEEN 1 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_street_len'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_street_len
      CHECK (pickup_street IS NULL OR length(btrim(pickup_street)) BETWEEN 1 AND 160);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_place_len'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_place_len
      CHECK (pickup_place_name IS NULL OR length(btrim(pickup_place_name)) BETWEEN 1 AND 160);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_landmark_len'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_landmark_len
      CHECK (pickup_landmark IS NULL OR length(btrim(pickup_landmark)) BETWEEN 1 AND 180);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_instructions_len'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_instructions_len
      CHECK (pickup_instructions IS NULL OR length(btrim(pickup_instructions)) BETWEEN 1 AND 400);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_coords_valid'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_coords_valid
      CHECK (
        (pickup_latitude IS NULL AND pickup_longitude IS NULL)
        OR (
          pickup_latitude IS NOT NULL
          AND pickup_longitude IS NOT NULL
          AND pickup_latitude BETWEEN -90 AND 90
          AND pickup_longitude BETWEEN -180 AND 180
          AND NOT (pickup_latitude = 0 AND pickup_longitude = 0)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'listing_public_localities_precision_valid'
      AND conrelid = 'public.listing_public_localities'::regclass
  ) THEN
    ALTER TABLE public.listing_public_localities
      ADD CONSTRAINT listing_public_localities_precision_valid
      CHECK (location_precision IN ('confirmed_pin', 'barangay', 'locality'));
  END IF;
END;
$add_detailed_constraints$;

CREATE OR REPLACE FUNCTION public.set_listing_public_localities_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $fn$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_listing_public_localities_updated_at
  ON public.listing_public_localities;
CREATE TRIGGER trg_listing_public_localities_updated_at
BEFORE UPDATE ON public.listing_public_localities
FOR EACH ROW
EXECUTE FUNCTION public.set_listing_public_localities_updated_at();

REVOKE ALL ON FUNCTION public.set_listing_public_localities_updated_at()
  FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.listing_public_localities IS
  'Seller-consented public pickup location per listing (city/municipality, optional barangay, purok/sitio, street, pickup point name, landmark, public pickup instructions, and optional Seller-confirmed public map coordinates). Never stores private residential or dispatch coordinates.';

COMMIT;

-- ROLLBACK (only after explicit owner authorization):
-- BEGIN;
-- DROP TRIGGER IF EXISTS trg_listing_public_localities_updated_at ON public.listing_public_localities;
-- DROP FUNCTION IF EXISTS public.set_listing_public_localities_updated_at();
-- ALTER TABLE public.listing_public_localities
--   DROP CONSTRAINT IF EXISTS listing_public_localities_precision_valid,
--   DROP CONSTRAINT IF EXISTS listing_public_localities_coords_valid,
--   DROP CONSTRAINT IF EXISTS listing_public_localities_instructions_len,
--   DROP CONSTRAINT IF EXISTS listing_public_localities_landmark_len,
--   DROP CONSTRAINT IF EXISTS listing_public_localities_place_len,
--   DROP CONSTRAINT IF EXISTS listing_public_localities_street_len,
--   DROP CONSTRAINT IF EXISTS listing_public_localities_purok_len,
--   DROP CONSTRAINT IF EXISTS listing_public_localities_barangay_len,
--   DROP COLUMN IF EXISTS updated_at,
--   DROP COLUMN IF EXISTS location_precision,
--   DROP COLUMN IF EXISTS pickup_longitude,
--   DROP COLUMN IF EXISTS pickup_latitude,
--   DROP COLUMN IF EXISTS pickup_instructions,
--   DROP COLUMN IF EXISTS pickup_landmark,
--   DROP COLUMN IF EXISTS pickup_place_name,
--   DROP COLUMN IF EXISTS pickup_street,
--   DROP COLUMN IF EXISTS pickup_purok_sitio,
--   DROP COLUMN IF EXISTS pickup_barangay;
-- COMMIT;
