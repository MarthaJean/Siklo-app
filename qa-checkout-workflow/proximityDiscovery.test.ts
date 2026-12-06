import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  formatAccountAddress,
  isApproximateLocation,
  isValidCoordinatePair,
  matchBarangayByName,
  parseSavedAccountLocation,
  sanitizeAccountLocation,
} from "../src/utils/userLocation.ts";
import {
  applyProximityDiscovery,
  formatApproximateDistance,
  formatTravelDuration,
  haversineDistanceKm,
  resolveListingOrigin,
} from "../src/utils/proximity.ts";
import type { ListingType } from "../src/stores/listingsData.ts";
import type { ListingPublicLocality } from "../src/stores/listingPublicLocalities.ts";

const makeListing = (overrides: Partial<ListingType> & { id: number }): ListingType => ({
  id: overrides.id,
  created_at: overrides.created_at ?? "2026-11-28T08:00:00Z",
  seller_id: overrides.seller_id ?? "11111111-1111-1111-1111-111111111111",
  title: overrides.title ?? `Listing ${overrides.id}`,
  type: overrides.type ?? "Rice Byproduct",
  description: overrides.description ?? "Clean agricultural biowaste",
  price: overrides.price ?? 25,
  quality: overrides.quality ?? "Clean and dry",
  status: overrides.status ?? "active",
  image_url: overrides.image_url ?? null,
  estimated_weight_kg: overrides.estimated_weight_kg ?? 10,
  stock_on_hand: overrides.stock_on_hand ?? 20,
  stock_reserved: overrides.stock_reserved ?? 0,
  stock_sold: overrides.stock_sold ?? 0,
  measurement_unit: overrides.measurement_unit ?? "kg",
  stock_updated_at: overrides.stock_updated_at ?? null,
});

const BUTUAN_POINT = { latitude: 8.95, longitude: 125.54 };
const CABADBARAN_POINT = { latitude: 9.12, longitude: 125.54 };
const BAYUGAN_POINT = { latitude: 8.76, longitude: 125.77 };

const testListings: ListingType[] = [
  makeListing({
    id: 101,
    title: "Bayugan Coconut Husks",
    type: "Coconut",
    price: 40,
    created_at: "2026-12-03T10:00:00Z",
  }),
  makeListing({
    id: 102,
    title: "Cabadbaran Rice Bran",
    type: "Rice Byproduct",
    price: 15,
    created_at: "2026-12-02T10:00:00Z",
  }),
  makeListing({
    id: 103,
    title: "Butuan Rice Husk",
    type: "Rice Byproduct",
    price: 20,
    created_at: "2026-12-01T10:00:00Z",
  }),
  makeListing({
    id: 104,
    title: "Unlocated Compost Mix",
    type: "Compost",
    price: 10,
    created_at: "2026-12-04T10:00:00Z",
  }),
];

const localityMap = new Map<number, ListingPublicLocality>([
  [
    101,
    {
      listing_id: 101,
      pickup_locality: "Bayugan City",
      pickup_locality_type: "city",
      pickup_province: "Agusan del Sur",
      publicly_confirmed: true,
    },
  ],
  [
    102,
    {
      listing_id: 102,
      pickup_locality: "Cabadbaran City",
      pickup_locality_type: "city",
      pickup_province: "Agusan del Norte",
      publicly_confirmed: true,
    },
  ],
  [
    103,
    {
      listing_id: 103,
      pickup_locality: "Butuan City",
      pickup_locality_type: "city",
      pickup_province: "Agusan del Norte",
      publicly_confirmed: true,
    },
  ],
]);

test("coordinate validation rejects invalid ranges, NaN, and Null Island", () => {
  assert.equal(isValidCoordinatePair(8.95, 125.54), true);
  assert.equal(isValidCoordinatePair(0, 0), false);
  assert.equal(isValidCoordinatePair(95, 125.54), false);
  assert.equal(isValidCoordinatePair(8.95, 190), false);
  assert.equal(isValidCoordinatePair(Number.NaN, 125.54), false);
});

test("account location sanitization preserves human-readable address and rejects incomplete records", () => {
  const valid = sanitizeAccountLocation({
    regionCode: "1600000000",
    regionName: "Region XIII (Caraga)",
    provinceCode: "1600200000",
    provinceName: "Agusan del Norte",
    cityCode: "1630400000",
    cityName: "Butuan City",
    barangayCode: "1630400043",
    barangayName: "Libertad",
    addressDetails: "Purok 3",
    latitude: 8.9475,
    longitude: 125.5081,
    precision: "gps",
    method: "gps",
  });
  assert.ok(valid);
  assert.equal(
    valid.formattedAddress,
    "Purok 3, Libertad, Butuan City, Agusan del Norte",
  );
  assert.equal(isApproximateLocation(valid), false);
  assert.equal(parseSavedAccountLocation({ location: valid })?.cityName, "Butuan City");

  assert.equal(
    sanitizeAccountLocation({ provinceName: "Agusan del Norte", latitude: 8.95, longitude: 125.54 }),
    null,
  );
  assert.equal(
    sanitizeAccountLocation({ provinceName: "Agusan del Norte", cityName: "Butuan City", latitude: 0, longitude: 0 }),
    null,
  );
});

test("approximate precision detection and barangay matching work reliably", () => {
  assert.equal(isApproximateLocation({ precision: "locality_approximate" }), true);
  assert.equal(isApproximateLocation({ precision: "geocoded" }), true);
  assert.equal(isApproximateLocation({ precision: "pin" }), false);
  assert.equal(
    formatAccountAddress({
      barangayName: "Libertad",
      cityName: "Butuan City",
      provinceName: "Agusan del Norte",
    }),
    "Libertad, Butuan City, Agusan del Norte",
  );

  const match = matchBarangayByName(
    [
      { code: "1", name: "Ambago" },
      { code: "2", name: "Libertad" },
    ],
    "Barangay Libertad",
  );
  assert.equal(match?.code, "2");
});

test("haversine distance calculates accurate Caraga inter-city distances", () => {
  const butuanToCabadbaran = haversineDistanceKm(BUTUAN_POINT, CABADBARAN_POINT);
  const butuanToBayugan = haversineDistanceKm(BUTUAN_POINT, BAYUGAN_POINT);
  const cabadbaranToBayugan = haversineDistanceKm(CABADBARAN_POINT, BAYUGAN_POINT);

  assert.ok(butuanToCabadbaran !== null && butuanToCabadbaran > 18 && butuanToCabadbaran < 20);
  assert.ok(butuanToBayugan !== null && butuanToBayugan > 32 && butuanToBayugan < 34);
  assert.ok(cabadbaranToBayugan !== null && cabadbaranToBayugan > 46 && cabadbaranToBayugan < 49);
  assert.equal(haversineDistanceKm(null, BUTUAN_POINT), null);
});

test("distance formatting never fabricates zero kilometers for unknown locations", () => {
  assert.equal(formatApproximateDistance(null), null);
  assert.equal(formatApproximateDistance(undefined), null);
  assert.equal(formatApproximateDistance(-3), null);
  assert.equal(formatApproximateDistance(3.24), "Approximately 3.2 km away");
  assert.equal(formatApproximateDistance(0.05), "Less than 0.2 km away (approx.)");
  assert.equal(formatTravelDuration(34), "34 min");
  assert.equal(formatTravelDuration(85), "1 hr 25 min");
});

test("resolveListingOrigin returns null for unlocated or unconfirmed listings", () => {
  assert.ok(resolveListingOrigin(103, localityMap));
  assert.equal(resolveListingOrigin(104, localityMap), null);

  const unconfirmed = new Map<number, ListingPublicLocality>([
    [
      999,
      {
        listing_id: 999,
        pickup_locality: "Butuan City",
        pickup_locality_type: "city",
        pickup_province: "Agusan del Norte",
        publicly_confirmed: false,
      },
    ],
  ]);
  assert.equal(resolveListingOrigin(999, unconfirmed), null);
});

test("nearest and recommended sorting prioritize nearby sellers and re-rank when Buyer location changes", () => {
  // Buyer in Libertad, Butuan City (just west of Butuan center)
  const nearButuan = applyProximityDiscovery(testListings, {
    buyerPoint: { latitude: 8.947, longitude: 125.51 },
    localityByListingId: localityMap,
    sort: "nearest",
  });

  assert.deepEqual(
    nearButuan.map((item) => item.listing.id),
    [103, 102, 101, 104],
    "Butuan should come first, then Cabadbaran, then Bayugan, with unlocated last",
  );
  assert.equal(nearButuan[3].distanceKm, null, "Unlocated listing must not get a fabricated distance");

  // Buyer moves to Bayugan City
  const nearBayugan = applyProximityDiscovery(testListings, {
    buyerPoint: { latitude: 8.758, longitude: 125.768 },
    localityByListingId: localityMap,
    sort: "recommended",
  });

  assert.deepEqual(
    nearBayugan.map((item) => item.listing.id),
    [101, 103, 102, 104],
    "Changing Buyer location to Bayugan must immediately prioritize Bayugan listings first",
  );

  // Farthest first reverses known-distance listings while keeping unlocated at the end
  const farthestFromBayugan = applyProximityDiscovery(testListings, {
    buyerPoint: { latitude: 8.758, longitude: 125.768 },
    localityByListingId: localityMap,
    sort: "farthest",
  });
  assert.deepEqual(
    farthestFromBayugan.map((item) => item.listing.id),
    [102, 103, 101, 104],
  );
});

test("distance radius filters combine cleanly with keyword, category, and price filters", () => {
  const within25KmFromButuan = applyProximityDiscovery(testListings, {
    buyerPoint: { latitude: 8.947, longitude: 125.51 },
    localityByListingId: localityMap,
    sort: "nearest",
    maxDistanceKm: 25,
  });
  assert.deepEqual(
    within25KmFromButuan.map((item) => item.listing.id),
    [103, 102],
    "Only Butuan (~3.3 km) and Cabadbaran (~19.5 km) are within 25 km",
  );

  const within5KmFromButuan = applyProximityDiscovery(testListings, {
    buyerPoint: { latitude: 8.947, longitude: 125.51 },
    localityByListingId: localityMap,
    sort: "nearest",
    maxDistanceKm: 5,
    category: "Rice Byproduct",
    query: "rice",
    maxPrice: 25,
  });
  assert.deepEqual(
    within5KmFromButuan.map((item) => item.listing.id),
    [103],
  );

  // Any distance preserves unlocated listings
  const anyDistance = applyProximityDiscovery(testListings, {
    buyerPoint: { latitude: 8.947, longitude: 125.51 },
    localityByListingId: localityMap,
    sort: "recommended",
    maxDistanceKm: null,
  });
  assert.equal(anyDistance.length, 4);
  assert.equal(anyDistance.some((item) => item.listing.id === 104), true);
});

test("marketplace without a saved Buyer location does not fabricate distances or filter out unlocated listings", () => {
  const results = applyProximityDiscovery(testListings, {
    buyerPoint: null,
    localityByListingId: localityMap,
    sort: "newest",
    maxDistanceKm: 10,
  });
  assert.equal(results.length, 4);
  assert.equal(results.every((item) => item.distanceKm === null), true);
});

test("dark theme scoped CSS rules never emit unscoped .v-theme--dark global filters", () => {
  const root = path.resolve(import.meta.dirname, "..");
  for (const relPath of [
    "src/pages/Auth.vue",
    "src/pages/account/GoogleAccountCompleteView.vue",
  ]) {
    const content = fs.readFileSync(path.join(root, relPath), "utf8");
    assert.equal(
      /:global\(\.v-theme--dark\)\s+\S/.test(content),
      false,
      `${relPath} must wrap the full descendant selector inside :global(...) so Vue scoped CSS does not emit an unscoped .v-theme--dark rule`,
    );
  }
});

test("SellerDeliverySettings uses a valid MDI icon for registered account location", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const content = fs.readFileSync(
    path.join(root, "src/pages/seller/SellerDeliverySettings.vue"),
    "utf8",
  );
  assert.equal(content.includes("mdi-account-location"), false);
  assert.equal(content.includes("mdi-map-marker-account-outline"), true);
});
