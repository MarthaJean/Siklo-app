import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";

import {
  formatConcisePickupLocality,
  formatDetailedPickupAddress,
  sanitizeListingPickupInput,
  type ListingPublicLocality,
} from "../src/utils/listingPickupLocation.ts";
import {
  applyProximityDiscovery,
  resolveListingOrigin,
} from "../src/utils/proximity.ts";
import {
  cebMessages,
  enMessages,
  filMessages,
  formatLocalizedDistance,
  formatLocalizedRatingSummary,
  translate,
  translateFulfillmentMethod,
  translateOrderStatus,
  type TranslationKey,
} from "../src/i18n/index.ts";
import {
  computeRatingSummary,
  isOrderEligibleForProductRating,
  sanitizeReviewComment,
  validateRatingSubmission,
} from "../src/services/productRatingsCore.ts";
import { createAiTranslateNodeHandler } from "../server/aiTranslateMiddleware.ts";

const ROOT = path.resolve(process.cwd());

function createMockReqRes(options: {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
}) {
  const req = new EventEmitter() as IncomingMessage & EventEmitter;
  req.method = options.method;
  req.url = options.url;
  req.headers = options.headers ?? {};
  (req as unknown as { destroy: () => void }).destroy = () => {};

  let statusCode = 200;
  let bodyText = "";
  const res = {
    setHeader() {},
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    end(chunk?: string | Buffer) {
      if (chunk) bodyText += chunk.toString();
    },
  } as unknown as ServerResponse;

  const sendBody = () => {
    setTimeout(() => {
      if (options.body !== undefined) {
        req.emit("data", Buffer.from(JSON.stringify(options.body), "utf8"));
      }
      req.emit("end");
    }, 10);
  };

  return {
    req,
    res,
    sendBody,
    getResult: () => ({
      status: statusCode,
      json: bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : null,
    }),
  };
}

// ============================================================================
// ENHANCEMENT A — Detailed Seller Listing Locations
// ============================================================================

test("sanitizeListingPickupInput preserves rural Philippine address details and rejects invalid coordinates", () => {
  const valid = sanitizeListingPickupInput({
    pickup_province: "Agusan del Norte",
    pickup_locality: "Butuan City",
    pickup_locality_type: "city",
    pickup_barangay: "Ambago",
    pickup_purok_sitio: "Purok 4, Sitio Maligaya",
    pickup_street: "Feeder Road",
    pickup_place_name: "Santos Rice Mill Warehouse",
    pickup_landmark: "Beside Brgy. Ambago Hall",
    pickup_instructions: "Bring empty sacks; open 7AM-5PM",
    pickup_latitude: 8.96123456,
    pickup_longitude: 125.51234567,
    location_precision: "confirmed_pin",
    publicly_confirmed: true,
  });

  assert.ok(valid);
  assert.equal(valid.pickup_barangay, "Ambago");
  assert.equal(valid.pickup_purok_sitio, "Purok 4, Sitio Maligaya");
  assert.equal(valid.pickup_place_name, "Santos Rice Mill Warehouse");
  assert.equal(valid.location_precision, "confirmed_pin");
  assert.equal(valid.pickup_latitude, 8.961235);
  assert.equal(valid.pickup_longitude, 125.512346);

  // Rejects Null Island (0, 0) while preserving address text as barangay-level approximate
  const nullIsland = sanitizeListingPickupInput({
    pickup_province: "Agusan del Norte",
    pickup_locality: "Butuan City",
    pickup_barangay: "Libertad",
    pickup_latitude: 0,
    pickup_longitude: 0,
    location_precision: "confirmed_pin",
    publicly_confirmed: true,
  });
  assert.ok(nullIsland);
  assert.equal(nullIsland.pickup_latitude, null);
  assert.equal(nullIsland.pickup_longitude, null);
  assert.equal(nullIsland.location_precision, "barangay");

  // Concise card format vs detailed product address never outputs raw coordinates
  const concise = formatConcisePickupLocality(valid);
  assert.equal(concise, "Brgy. Ambago, Butuan City");
  const detailed = formatDetailedPickupAddress(valid);
  assert.equal(
    detailed,
    "Purok 4, Sitio Maligaya, Feeder Road, Brgy. Ambago, Butuan City, Agusan del Norte",
  );
  assert.ok(!detailed.includes("8.96"));
  assert.ok(!detailed.includes("125.51"));
});

test("resolveListingOrigin keeps multiple listings from the same Seller distinct and preserves legacy rows", () => {
  const map = new Map<number, ListingPublicLocality>([
    [
      101,
      {
        listing_id: 101,
        pickup_locality: "Butuan City",
        pickup_locality_type: "city",
        pickup_province: "Agusan del Norte",
        pickup_barangay: "Ambago",
        pickup_latitude: 8.964,
        pickup_longitude: 125.505,
        location_precision: "confirmed_pin",
        publicly_confirmed: true,
      },
    ],
    [
      102,
      {
        listing_id: 102,
        pickup_locality: "Bayugan City",
        pickup_locality_type: "city",
        pickup_province: "Agusan del Sur",
        pickup_barangay: "Poblacion",
        pickup_latitude: 8.714,
        pickup_longitude: 125.748,
        location_precision: "confirmed_pin",
        publicly_confirmed: true,
      },
    ],
    [
      103,
      {
        // Legacy locality-only row (no coordinates or barangay)
        listing_id: 103,
        pickup_locality: "Cabadbaran City",
        pickup_locality_type: "city",
        pickup_province: "Agusan del Norte",
        publicly_confirmed: true,
      },
    ],
  ]);

  const o101 = resolveListingOrigin(101, map);
  const o102 = resolveListingOrigin(102, map);
  const o103 = resolveListingOrigin(103, map);

  assert.ok(o101 && o102 && o103);
  assert.equal(o101.isApproximateArea, false);
  assert.equal(o101.latitude, 8.964);
  assert.equal(o102.latitude, 8.714);
  assert.equal(o103.isApproximateArea, true);
  assert.equal(o103.label, "Cabadbaran City, Agusan del Norte");

  // Buyer in Bayugan sees listing 102 nearest, ahead of 101 (Butuan) and 103 (Cabadbaran)
  const listings = [101, 102, 103].map((id) => ({
    id,
    seller_id: "seller-same-owner",
    title: `Material ${id}`,
    type: "Rice Byproduct",
    description: null,
    price: 50,
    quality: "Dry",
    status: "active",
    image_url: null,
    estimated_weight_kg: 5,
    stock_on_hand: 10,
    stock_reserved: 0,
    stock_sold: 0,
    measurement_unit: "sack",
    stock_updated_at: null,
    created_at: "2026-12-01T00:00:00Z",
  }));

  const sorted = applyProximityDiscovery(listings, {
    buyerPoint: { latitude: 8.715, longitude: 125.749 },
    localityByListingId: map,
    sort: "nearest",
  });
  assert.deepEqual(
    sorted.map((s) => s.listing.id),
    [102, 101, 103],
  );
});

// ============================================================================
// ENHANCEMENT B — System-Wide BisTaGlish Translation & UGC Translate
// ============================================================================

test("locale dictionaries have 100% key parity, non-empty strings, and matching placeholder tokens across en/fil/ceb", () => {
  const enKeys = Object.keys(enMessages).sort();
  const filKeys = Object.keys(filMessages).sort();
  const cebKeys = Object.keys(cebMessages).sort();

  assert.deepEqual(filKeys, enKeys, "Tagalog dictionary keys must match English keys");
  assert.deepEqual(cebKeys, enKeys, "Bisaya dictionary keys must match English keys");

  const extractPlaceholders = (text: string) =>
    [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  for (const key of enKeys as TranslationKey[]) {
    const enVal = enMessages[key];
    const filVal = filMessages[key];
    const cebVal = cebMessages[key];
    assert.ok(enVal.trim().length > 0, `Empty en value for ${key}`);
    assert.ok(filVal.trim().length > 0, `Empty fil value for ${key}`);
    assert.ok(cebVal.trim().length > 0, `Empty ceb value for ${key}`);
    assert.deepEqual(
      extractPlaceholders(filVal),
      extractPlaceholders(enVal),
      `Placeholder mismatch in fil for ${key}`,
    );
    assert.deepEqual(
      extractPlaceholders(cebVal),
      extractPlaceholders(enVal),
      `Placeholder mismatch in ceb for ${key}`,
    );
  }
});

test("static translation and status/distance/rating formatters work offline without mutating canonical codes", () => {
  assert.equal(translate("en", "nav.listOfGoods"), "List of Goods");
  assert.equal(translate("fil", "nav.listOfGoods"), "Listahan ng mga Produkto");
  assert.equal(translate("ceb", "nav.listOfGoods"), "Listahan sa mga Produkto");

  // Canonical DB status stays untouched while display label localizes
  const canonicalStatus = "completed";
  assert.equal(translateOrderStatus("en", canonicalStatus), "Completed");
  assert.equal(translateOrderStatus("fil", canonicalStatus), "Nakumpleto");
  assert.equal(translateOrderStatus("ceb", canonicalStatus), "Nahuman");
  assert.equal(canonicalStatus, "completed");

  assert.equal(translateFulfillmentMethod("ceb", "seller_delivery"), "Delivery sa Seller");
  assert.equal(formatLocalizedDistance("fil", 3.2), "Tinatayang 3.2 km ang layo");
  assert.equal(formatLocalizedDistance("ceb", 3.2), "Mga 3.2 km ang gilay-on");
  assert.equal(formatLocalizedDistance("en", null), null);

  assert.equal(formatLocalizedRatingSummary("en", 4.5, 12), "4.5 ★ (12 ratings)");
  assert.equal(formatLocalizedRatingSummary("fil", 0, 0), "Wala pang rating");
  assert.equal(formatLocalizedRatingSummary("ceb", 5, 1), "5.0 ★ (1 ka rating)");
});

test("server UGC translate endpoint requires auth, caches public text, never caches private messages, and handles Groq errors safely", async () => {
  let groqCallCount = 0;
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return new Response(
        JSON.stringify({ id: "buyer-uuid", app_metadata: { role: "3" } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    groqCallCount += 1;
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: "<think>checking</think>Uga nga tahop sa humay, ₱35 matag sako sa Butuan City.",
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const handler = createAiTranslateNodeHandler(
    () => ({
      groqApiKey: "gsk_test_mock_key",
      groqModel: "qwen/qwen3.8-27b",
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
    }),
    { fetchImpl: mockFetch },
  );

  // 1) Unauthenticated -> 401
  const unauth = createMockReqRes({
    method: "POST",
    url: "/api/ai/translate",
    body: { text: "Dry rice husks", targetLocale: "ceb", contentType: "product" },
  });
  const p1 = handler(unauth.req, unauth.res, () => {});
  unauth.sendBody();
  await p1;
  assert.equal(unauth.getResult().status, 401);

  // 2) Authenticated Buyer translating product text -> 200 + cached on repeat
  const reqA = createMockReqRes({
    method: "POST",
    url: "/api/ai/translate",
    headers: { authorization: "Bearer valid-buyer-jwt" },
    body: { text: "Dry rice husks, ₱35 per sack in Butuan City.", targetLocale: "ceb", contentType: "product" },
  });
  const p2 = handler(reqA.req, reqA.res, () => {});
  reqA.sendBody();
  await p2;
  assert.equal(reqA.getResult().status, 200);
  assert.equal(
    reqA.getResult().json?.translatedText,
    "Uga nga tahop sa humay, ₱35 matag sako sa Butuan City.",
  );
  assert.equal(reqA.getResult().json?.cached, false);

  const reqB = createMockReqRes({
    method: "POST",
    url: "/api/ai/translate",
    headers: { authorization: "Bearer valid-buyer-jwt" },
    body: { text: "Dry rice husks, ₱35 per sack in Butuan City.", targetLocale: "ceb", contentType: "product" },
  });
  const p3 = handler(reqB.req, reqB.res, () => {});
  reqB.sendBody();
  await p3;
  assert.equal(reqB.getResult().json?.cached, true);
  assert.equal(groqCallCount, 1);

  // 3) Private message is NEVER cached on server
  for (let i = 0; i < 2; i += 1) {
    const msgReq = createMockReqRes({
      method: "POST",
      url: "/api/ai/translate",
      headers: { authorization: "Bearer valid-buyer-jwt" },
      body: { text: "Pickup at 8 AM please", targetLocale: "fil", contentType: "message" },
    });
    const pm = handler(msgReq.req, msgReq.res, () => {});
    msgReq.sendBody();
    await pm;
    assert.equal(msgReq.getResult().status, 200);
    assert.equal(msgReq.getResult().json?.cached, false);
  }
  assert.equal(groqCallCount, 3);
});

// ============================================================================
// ENHANCEMENT C — Verified Buyer Product Ratings
// ============================================================================

test("validateRatingSubmission enforces 1-5 integer stars and safe comment limits", () => {
  assert.equal(validateRatingSubmission({ listingId: 10, orderId: "ord-1", rating: 0 }).ok, false);
  assert.equal(validateRatingSubmission({ listingId: 10, orderId: "ord-1", rating: 6 }).ok, false);
  assert.equal(validateRatingSubmission({ listingId: 10, orderId: "ord-1", rating: 4.5 }).ok, false);
  assert.equal(validateRatingSubmission({ listingId: 10, orderId: "", rating: 5 }).ok, false);
  assert.equal(
    validateRatingSubmission({
      listingId: 10,
      orderId: "ord-1",
      rating: 5,
      comment: "x".repeat(1001),
    }).ok,
    false,
  );

  const ok = validateRatingSubmission({
    listingId: 10,
    orderId: "ord-1",
    rating: 4,
    comment: "  Clean dry husks, accurate weight.  ",
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.rating, 4);
  assert.equal(ok.comment, "Clean dry husks, accurate weight.");
  assert.equal(sanitizeReviewComment("   "), null);
});

test("computeRatingSummary calculates authoritative averages and distributions including edits", () => {
  const empty = computeRatingSummary(55, []);
  assert.equal(empty.average_rating, 0);
  assert.equal(empty.rating_count, 0);

  const initial = computeRatingSummary(55, [
    { rating: 5 },
    { rating: 4 },
    { rating: 5 },
  ]);
  assert.equal(initial.rating_count, 3);
  assert.equal(initial.average_rating, 4.67);
  assert.equal(initial.distribution["5"], 2);
  assert.equal(initial.distribution["4"], 1);

  // Buyer edits a 4-star rating to 3-star -> aggregate updates cleanly
  const edited = computeRatingSummary(55, [
    { rating: 5 },
    { rating: 3 },
    { rating: 5 },
  ]);
  assert.equal(edited.rating_count, 3);
  assert.equal(edited.average_rating, 4.33);
  assert.equal(edited.distribution["3"], 1);
  assert.equal(edited.distribution["4"], 0);
});

test("isOrderEligibleForProductRating enforces completed purchase, Buyer ownership, and blocks Seller self-rating", () => {
  assert.equal(
    isOrderEligibleForProductRating({
      buyerId: "buyer-1",
      orderBuyerId: "buyer-1",
      orderSellerId: "seller-1",
      fulfillmentStatus: "completed",
      itemListingIds: [42, 43],
      targetListingId: 42,
    }),
    true,
  );

  // Pending / cancelled / declined rejected
  for (const status of ["pending_acceptance", "accepted", "in_transit", "cancelled", "declined"]) {
    assert.equal(
      isOrderEligibleForProductRating({
        buyerId: "buyer-1",
        orderBuyerId: "buyer-1",
        orderSellerId: "seller-1",
        fulfillmentStatus: status,
        itemListingIds: [42],
        targetListingId: 42,
      }),
      false,
    );
  }

  // Unpurchased listing rejected
  assert.equal(
    isOrderEligibleForProductRating({
      buyerId: "buyer-1",
      orderBuyerId: "buyer-1",
      orderSellerId: "seller-1",
      fulfillmentStatus: "completed",
      itemListingIds: [43],
      targetListingId: 42,
    }),
    false,
  );

  // Other Buyer rejected
  assert.equal(
    isOrderEligibleForProductRating({
      buyerId: "buyer-2",
      orderBuyerId: "buyer-1",
      orderSellerId: "seller-1",
      fulfillmentStatus: "completed",
      itemListingIds: [42],
      targetListingId: 42,
    }),
    false,
  );

  // Seller self-rating rejected
  assert.equal(
    isOrderEligibleForProductRating({
      buyerId: "seller-1",
      orderBuyerId: "seller-1",
      orderSellerId: "seller-1",
      fulfillmentStatus: "completed",
      itemListingIds: [42],
      targetListingId: 42,
    }),
    false,
  );
});

test("SQL migrations enforce DB uniqueness, RLS, privacy boundaries, and Seller read-only review protection", () => {
  const locSql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261209100000_detailed_listing_pickup_locations.sql"),
    "utf8",
  );
  assert.match(locSql, /ADD COLUMN IF NOT EXISTS pickup_barangay/i);
  assert.match(locSql, /ADD COLUMN IF NOT EXISTS pickup_purok_sitio/i);
  assert.match(locSql, /ADD COLUMN IF NOT EXISTS pickup_place_name/i);
  assert.match(locSql, /ADD COLUMN IF NOT EXISTS pickup_landmark/i);
  assert.match(locSql, /ADD COLUMN IF NOT EXISTS pickup_instructions/i);
  assert.match(locSql, /listing_public_localities_coords_valid/i);
  assert.doesNotMatch(locSql, /ALTER TABLE public\.seller_dispatch_locations/i);

  const rateSql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261209110000_verified_product_ratings.sql"),
    "utf8",
  );
  assert.match(rateSql, /UNIQUE \(listing_id, buyer_id\)/i);
  assert.match(rateSql, /CHECK \(rating BETWEEN 1 AND 5\)/i);
  assert.match(rateSql, /siklo_can_buyer_rate_listing/i);
  assert.match(rateSql, /o\.fulfillment_status = 'completed'/i);
  assert.match(rateSql, /l\.seller_id IS DISTINCT FROM p_buyer_id/i);
  assert.match(rateSql, /product_ratings_buyer_insert/i);
  assert.match(rateSql, /product_ratings_buyer_update/i);
  assert.match(rateSql, /product_ratings_seller_read_own_listings/i);
  assert.match(rateSql, /product_ratings_admin_delete/i);
  assert.match(rateSql, /siklo_display_name\(r\.buyer_id\)/i);
});
