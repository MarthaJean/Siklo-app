-- Owner-approved production inventory correction.
-- Scope:
--   1. Transfer only the 14 confirmed legacy/demo listings to chanchan03.
--   2. Fill required checkout metadata without changing existing non-null prices.
--   3. Insert 15 idempotent demonstration inventory records for that Seller.
-- Historical orders, payments, users, roles, delivery settings, RBAC, and RLS are untouched.

BEGIN;

DO $preflight$
DECLARE
  v_seller_id constant uuid := 'fda02317-01fe-4ca2-b0a0-aa73f72ad321';
  v_legacy_ids constant bigint[] := ARRAY[11,12,13,14,15,19,20,21,22,23,24,25,26,27]::bigint[];
  v_found_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = v_seller_id
      AND raw_app_meta_data ->> 'role' = '2'
  ) THEN
    RAISE EXCEPTION 'Inventory migration aborted: target account is not the verified Role-2 Seller.';
  END IF;

  SELECT count(*)
  INTO v_found_count
  FROM public.listings
  WHERE id = ANY(v_legacy_ids);

  IF v_found_count <> cardinality(v_legacy_ids) THEN
    RAISE EXCEPTION
      'Inventory migration aborted: expected 14 legacy listings, found %.',
      v_found_count;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.listings
    WHERE id = 35
      AND seller_id = v_seller_id
  ) THEN
    RAISE EXCEPTION 'Inventory migration aborted: listing 35 ownership does not match the approved Seller.';
  END IF;
END;
$preflight$;

-- Preserve titles, descriptions, photographs, categories/types, quality, status,
-- and every existing non-null price. ID 22 had no price, so it receives the
-- minimum illustrative price needed to become purchasable.
UPDATE public.listings AS l
SET
  seller_id = 'fda02317-01fe-4ca2-b0a0-aa73f72ad321'::uuid,
  price = CASE WHEN l.id = 22 THEN coalesce(l.price, 85.00) ELSE l.price END,
  estimated_weight_kg = CASE l.id
    WHEN 11 THEN 8.00   -- compost bin
    WHEN 12 THEN 7.00   -- worm bin
    WHEN 13 THEN 3.00   -- bokashi starter kit
    WHEN 14 THEN 1.00   -- collection bags
    WHEN 15 THEN 20.00  -- bulk finished compost
    WHEN 19 THEN 1.50   -- broom/broomsticks
    WHEN 20 THEN 12.00  -- coconut biowaste
    WHEN 21 THEN 4.00   -- potted ornamental plant
    WHEN 22 THEN 10.00  -- wood shavings
    WHEN 23 THEN 8.00   -- e-waste material
    WHEN 24 THEN 12.00  -- coconut shells/fiber
    WHEN 25 THEN 15.00  -- rice hulls
    WHEN 26 THEN 8.00   -- dried corn cobs
    WHEN 27 THEN 5.00   -- coffee grounds
  END
WHERE l.id = ANY(ARRAY[11,12,13,14,15,19,20,21,22,23,24,25,26,27]::bigint[]);

-- The schema currently models sale unit and demonstration availability in the
-- listing description. estimated_weight_kg is the shipment weight per cart unit.
WITH inventory (
  title,
  type,
  description,
  price,
  quality,
  status,
  image_url,
  estimated_weight_kg
) AS (
  VALUES
    (
      'Rice Straw Bundles',
      'Agricultural Residue',
      'Clean, sun-dried rice straw for mulching, composting, or livestock bedding. Demonstration availability: 30 bundles; price per bundle.',
      45.00,
      'Dry and clean',
      'active',
      '/assets/inspiration-rice-husk.jpg',
      8.00
    ),
    (
      'Rice Bran By-product',
      'Agricultural Residue',
      'Fresh rice-milling bran suitable for compost mixes and soil conditioning demonstrations. Demonstration availability: 20 sacks; price per 10 kg sack.',
      120.00,
      'Fresh milling batch',
      'active',
      '/assets/inspiration-rice-husk.jpg',
      10.00
    ),
    (
      'Coconut Coir Fiber',
      'Organic Material',
      'Cleaned coconut coir fiber for erosion control, garden mulch, and craft applications. Demonstration availability: 25 sacks; price per sack.',
      90.00,
      'Clean and air-dried',
      'active',
      '/assets/inspiration-coconut-coir.jpg',
      8.00
    ),
    (
      'Coco Peat Growing Medium',
      'Organic Material',
      'Screened coco peat for seedling trays, potting blends, and moisture retention. Demonstration availability: 20 sacks; price per 15 kg sack.',
      180.00,
      'Screened and dry',
      'active',
      '/assets/inspiration-coconut-coir.jpg',
      15.00
    ),
    (
      'Banana Peel Feedstock',
      'Organic Waste',
      'Collected banana peels for controlled composting and organic fertilizer demonstrations. Demonstration availability: 40 kilograms; price per kilogram.',
      8.00,
      'Fresh, sorted organic material',
      'active',
      '/assets/inspiration-compost.jpg',
      1.00
    ),
    (
      'Chopped Banana Stems',
      'Agricultural Residue',
      'Chopped banana pseudostems for compost bulking and fiber recovery demonstrations. Demonstration availability: 18 bundles; price per bundle.',
      35.00,
      'Freshly chopped',
      'active',
      '/assets/inspiration-compost.jpg',
      12.00
    ),
    (
      'Dried Corn Husks',
      'Biowaste',
      'Sun-dried corn husks for compost browns, mulch, and craft use. Demonstration availability: 24 sacks; price per sack.',
      55.00,
      'Dry and sorted',
      'active',
      'https://lzcrnrjwiitsnoerouov.supabase.co/storage/v1/object/public/listings/0cb94182-a283-423a-9ab5-3dd122404d95/1779331501836-46273.jpg',
      7.00
    ),
    (
      'Sugarcane Bagasse',
      'Agricultural Residue',
      'Air-dried sugarcane bagasse for composting, biomass trials, and soil amendment demonstrations. Demonstration availability: 20 sacks; price per sack.',
      65.00,
      'Air-dried',
      'active',
      '/assets/inspiration-rice-husk.jpg',
      10.00
    ),
    (
      'Sorted Vegetable Scraps',
      'Organic Waste',
      'Source-separated vegetable trimmings for supervised composting demonstrations. Demonstration availability: 50 kilograms; price per kilogram.',
      7.00,
      'Fresh and source-separated',
      'active',
      '/assets/inspiration-compost.jpg',
      1.00
    ),
    (
      'Mixed Fruit Peel Waste',
      'Organic Waste',
      'Mixed fruit peels collected for composting and fermentation demonstrations. Demonstration availability: 45 kilograms; price per kilogram.',
      8.00,
      'Fresh and sorted',
      'active',
      '/assets/inspiration-compost.jpg',
      1.00
    ),
    (
      'Untreated Wood Sawdust',
      'Organic Material',
      'Fine sawdust from untreated wood for compost carbon, animal bedding, and absorbent use. Demonstration availability: 25 sacks; price per sack.',
      75.00,
      'Dry; untreated wood only',
      'active',
      'https://lzcrnrjwiitsnoerouov.supabase.co/storage/v1/object/public/listings/67c55b68-3376-4e85-8381-6627e92ce412/1778132815139-download.jpg',
      9.00
    ),
    (
      'Dried Leaf Compost Browns',
      'Compost Material',
      'Clean dried leaves for balancing wet compost inputs and garden mulching. Demonstration availability: 30 sacks; price per sack.',
      40.00,
      'Dry and free of mixed trash',
      'active',
      '/assets/inspiration-compost.jpg',
      6.00
    ),
    (
      'Peanut Shells',
      'Agricultural Residue',
      'Clean peanut shells for compost bulking, mulch, and biomass demonstrations. Demonstration availability: 60 kilograms; price per kilogram.',
      12.00,
      'Dry and sorted',
      'active',
      '/assets/inspiration-compost.jpg',
      1.00
    ),
    (
      'Used Mushroom Substrate',
      'Compost Material',
      'Spent mushroom growing substrate suitable for soil amendment and secondary composting. Demonstration availability: 18 sacks; price per 20 kg sack.',
      140.00,
      'Aged and ready for composting',
      'active',
      '/assets/inspiration-compost.jpg',
      20.00
    ),
    (
      'Vermicast Soil Amendment',
      'Organic Material',
      'Screened vermicast for garden beds, seedling mixes, and soil improvement demonstrations. Demonstration availability: 20 sacks; price per 10 kg sack.',
      190.00,
      'Screened and mature',
      'active',
      '/assets/inspiration-compost.jpg',
      10.00
    )
)
INSERT INTO public.listings (
  seller_id,
  title,
  type,
  description,
  price,
  quality,
  status,
  image_url,
  estimated_weight_kg
)
SELECT
  'fda02317-01fe-4ca2-b0a0-aa73f72ad321'::uuid,
  i.title,
  i.type,
  i.description,
  i.price,
  i.quality,
  i.status,
  i.image_url,
  i.estimated_weight_kg
FROM inventory i
WHERE NOT EXISTS (
  SELECT 1
  FROM public.listings existing
  WHERE existing.seller_id = 'fda02317-01fe-4ca2-b0a0-aa73f72ad321'::uuid
    AND lower(btrim(existing.title)) = lower(btrim(i.title))
);

DO $verification$
DECLARE
  v_seller_id constant uuid := 'fda02317-01fe-4ca2-b0a0-aa73f72ad321';
  v_legacy_ids constant bigint[] := ARRAY[11,12,13,14,15,19,20,21,22,23,24,25,26,27]::bigint[];
  v_demo_titles constant text[] := ARRAY[
    'Rice Straw Bundles',
    'Rice Bran By-product',
    'Coconut Coir Fiber',
    'Coco Peat Growing Medium',
    'Banana Peel Feedstock',
    'Chopped Banana Stems',
    'Dried Corn Husks',
    'Sugarcane Bagasse',
    'Sorted Vegetable Scraps',
    'Mixed Fruit Peel Waste',
    'Untreated Wood Sawdust',
    'Dried Leaf Compost Browns',
    'Peanut Shells',
    'Used Mushroom Substrate',
    'Vermicast Soil Amendment'
  ]::text[];
  v_invalid_count integer;
BEGIN
  SELECT count(*)
  INTO v_invalid_count
  FROM public.listings l
  WHERE (
      l.id = ANY(v_legacy_ids)
      OR (
        l.seller_id = v_seller_id
        AND l.title = ANY(v_demo_titles)
      )
    )
    AND (
      l.seller_id <> v_seller_id
      OR l.status IS DISTINCT FROM 'active'
      OR l.price IS NULL
      OR l.price < 0
      OR l.estimated_weight_kg IS NULL
      OR l.estimated_weight_kg <= 0
      OR NOT public.siklo_listing_is_purchase_eligible(l.id)
    );

  IF v_invalid_count <> 0 THEN
    RAISE EXCEPTION
      'Inventory migration aborted: % intended listings failed eligibility verification.',
      v_invalid_count;
  END IF;

  IF (
    SELECT count(*)
    FROM public.listings
    WHERE seller_id = v_seller_id
      AND title = ANY(v_demo_titles)
  ) <> cardinality(v_demo_titles) THEN
    RAISE EXCEPTION 'Inventory migration aborted: the 15 demonstration listings were not present exactly once by title.';
  END IF;
END;
$verification$;

COMMIT;
