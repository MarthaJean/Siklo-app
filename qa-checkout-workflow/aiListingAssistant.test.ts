import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  extractJsonObject,
  mergeAiSuggestionIntoForm,
  normalizeSupportedCategory,
  normalizeSupportedUnit,
  validateAiListingPayload,
  validateImageDataUrl,
} from "../src/services/aiListingCore.ts";
import { handleAiListingRequest } from "../server/aiListingMiddleware.ts";
import { applyProximityDiscovery } from "../src/utils/proximity.ts";
import type { ListingType } from "../src/stores/listingsData.ts";
import type { ListingPublicLocality } from "../src/stores/listingPublicLocalities.ts";

const makeSellerFetchMock = (groqStatus: number, groqBody: unknown, role: string = "2") => {
  return (async (input: string | URL) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return new Response(
        JSON.stringify({ id: "seller-uuid-1", app_metadata: { role } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify(groqBody), {
      status: groqStatus,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
};

const baseEnv = {
  groqApiKey: "test-placeholder-server-key",
  groqModel: "qwen/qwen3.8-27b",
  supabaseUrl: "https://example.supabase.co",
  supabaseAnonKey: "anon-key",
};

test("extractJsonObject strips Qwen think blocks and markdown fences cleanly", () => {
  const raw = `<think>analyzing husks...</think>\n\`\`\`json\n{"title":"Dried Rice Husks","category":"Rice Byproduct"}\n\`\`\``;
  const parsed = extractJsonObject(raw);
  assert.deepEqual(parsed, {
    title: "Dried Rice Husks",
    category: "Rice Byproduct",
  });
  assert.equal(extractJsonObject("not json at all"), null);
});

test("supported category and unit mapping reject invented enums safely", () => {
  assert.equal(normalizeSupportedCategory("Rice Byproduct"), "Rice Byproduct");
  assert.equal(normalizeSupportedCategory("agricultural by-product"), "Agricultural Residue");
  assert.equal(normalizeSupportedCategory("Magic Space Dust"), null);

  assert.equal(normalizeSupportedUnit("kg"), "kilogram");
  assert.equal(normalizeSupportedUnit("sacks"), "sack");
  assert.equal(normalizeSupportedUnit("bushel"), null);
});

test("validateAiListingPayload sanitizes unverifiable certification claims and marks uncertain fields", () => {
  const validated = validateAiListingPayload({
    isAgriculturalBiowaste: true,
    title: "Dried Rice Husks",
    category: "Unknown Fancy Category",
    productType: "Rice Husks",
    description:
      "Lab-verified food-grade contaminant-free dried rice husks with exact moisture percentage of 11.2% for composting.",
    quality: "Appears dry and clean",
    observations: ["Material appears dry", "Stored in sacks"],
    suggestedUses: ["Composting", "Mulch"],
    suggestedUnit: "sack",
    suggestedPrice: null,
  });

  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  assert.equal(validated.suggestion.category, null);
  assert.equal(validated.suggestion.suggestedUnit, "sack");
  assert.equal(validated.suggestion.suggestedPrice, null);
  assert.equal(validated.suggestion.requiresSellerConfirmation, true);
  assert.equal(validated.suggestion.uncertainFields.includes("category"), true);
  assert.equal(validated.suggestion.uncertainFields.includes("suggestedPrice"), true);
  assert.equal(/food-grade|contaminant-free|lab-verified|11\.2%/i.test(validated.suggestion.description || ""), false);
});

test("validateAiListingPayload handles non-agricultural materials gracefully", () => {
  const validated = validateAiListingPayload({
    isAgriculturalBiowaste: false,
    nonBiowasteReason: "The image appears to show a laptop computer, not agricultural biowaste.",
    title: null,
    category: null,
    description: null,
  });
  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  assert.equal(validated.suggestion.isAgriculturalBiowaste, false);
  assert.ok(validated.suggestion.nonBiowasteReason?.includes("laptop"));
  assert.equal(validated.suggestion.title, null);
});

test("validateImageDataUrl enforces PNG/JPG/WEBP MIME types and 5 MB limit", () => {
  const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  assert.equal(validateImageDataUrl(tinyPng).valid, true);
  assert.equal(validateImageDataUrl("data:image/gif;base64,R0lGODlhAQABAAAAACw=").valid, false);
  assert.equal(validateImageDataUrl("data:application/pdf;base64,JVBERi0xLjQ=").valid, false);
});

test("mergeAiSuggestionIntoForm preserves Seller-entered fields unless overwrite is explicitly enabled", () => {
  const suggestion = {
    isAgriculturalBiowaste: true,
    nonBiowasteReason: null,
    title: "AI Rice Husks",
    category: "Rice Byproduct" as const,
    productType: "Rice Husks",
    description: "AI generated description",
    quality: "Appears dry",
    observations: [],
    suggestedUses: [],
    suggestedUnit: "sack" as const,
    suggestedPrice: null,
    uncertainFields: ["suggestedPrice"],
    requiresSellerConfirmation: true as const,
  };

  const current = {
    title: "Seller Custom Rice Husk Title",
    type: "",
    description: "",
    quality: "Sun-dried 3 days",
    measurementUnit: "",
  };

  const safeMerge = mergeAiSuggestionIntoForm(current, suggestion, false);
  assert.equal(safeMerge.next.title, "Seller Custom Rice Husk Title");
  assert.equal(safeMerge.next.quality, "Sun-dried 3 days");
  assert.equal(safeMerge.next.type, "Rice Byproduct");
  assert.equal(safeMerge.next.description, "AI generated description");
  assert.equal(safeMerge.next.measurementUnit, "sack");
  assert.deepEqual(safeMerge.preservedFields, ["title", "quality"]);

  const overwriteMerge = mergeAiSuggestionIntoForm(current, suggestion, true);
  assert.equal(overwriteMerge.next.title, "AI Rice Husks");
  assert.equal(overwriteMerge.next.quality, "Appears dry");
});

test("server AI endpoint enforces Seller-only JWT authorization and handles provider errors safely", async () => {
  // Missing auth -> 401
  const noAuth = await handleAiListingRequest(
    { method: "POST", authorization: undefined, body: { description: "Dry rice husks in sacks" } },
    baseEnv,
  );
  assert.equal(noAuth.status, 401);

  // Buyer role ("3") -> 403
  const buyerBlocked = await handleAiListingRequest(
    { method: "POST", authorization: "Bearer buyer-token", body: { description: "Dry rice husks in sacks" } },
    baseEnv,
    { fetchImpl: makeSellerFetchMock(200, {}, "3") },
  );
  assert.equal(buyerBlocked.status, 403);

  // Missing GROQ_API_KEY -> 503 with manual fallback message
  const noKey = await handleAiListingRequest(
    { method: "POST", authorization: "Bearer seller-token", body: { description: "Dry rice husks in sacks" } },
    { ...baseEnv, groqApiKey: "" },
    { fetchImpl: makeSellerFetchMock(200, {}, "2") },
  );
  assert.equal(noKey.status, 503);
  assert.equal(String(noKey.body.error).includes("manually"), true);

  // Empty input -> 400
  const emptyInput = await handleAiListingRequest(
    { method: "POST", authorization: "Bearer seller-token", body: { description: "" } },
    baseEnv,
    { fetchImpl: makeSellerFetchMock(200, {}, "2") },
  );
  assert.equal(emptyInput.status, 400);

  // HTTP 429 rate limit -> clean 429 message without leaking secrets
  const rateLimited = await handleAiListingRequest(
    { method: "POST", authorization: "Bearer seller-token", body: { description: "Dry rice husks in sacks" } },
    baseEnv,
    { fetchImpl: makeSellerFetchMock(429, { error: { message: "rate limit" } }, "2") },
  );
  assert.equal(rateLimited.status, 429);
  assert.equal(String(rateLimited.body.error).includes("test-placeholder-server-key"), false);

  // Malformed AI output -> 422
  const malformed = await handleAiListingRequest(
    { method: "POST", authorization: "Bearer seller-token", body: { description: "Dry rice husks in sacks" } },
    baseEnv,
    {
      fetchImpl: makeSellerFetchMock(
        200,
        { choices: [{ message: { content: "Sorry I cannot output JSON" } }] },
        "2",
      ),
    },
  );
  assert.equal(malformed.status, 422);

  // Valid description-only generation -> 200
  const valid = await handleAiListingRequest(
    {
      method: "POST",
      authorization: "Bearer seller-token",
      body: { description: "Rice husks left over from harvesting, dry and stored in sacks." },
    },
    baseEnv,
    {
      fetchImpl: makeSellerFetchMock(
        200,
        {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  isAgriculturalBiowaste: true,
                  title: "Dried Rice Husks in Sacks",
                  category: "Rice Byproduct",
                  productType: "Rice Husks",
                  description: "Harvest rice husks stored dry in sacks for composting or bedding.",
                  quality: "Appears dry",
                  observations: ["Stored in sacks"],
                  suggestedUses: ["Composting", "Mulching"],
                  suggestedUnit: "sack",
                  suggestedPrice: null,
                }),
              },
            },
          ],
        },
        "2",
      ),
    },
  );
  assert.equal(valid.status, 200);
  assert.equal(valid.body.inputMode, "description_only");
});

test("AI credentials are never referenced via VITE_ variables or hardcoded in client src/", () => {
  const srcDir = path.resolve(import.meta.dirname, "../src");
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|js|vue)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  for (const file of walk(srcDir)) {
    const text = fs.readFileSync(file, "utf8");
    assert.equal(text.includes("VITE_GROQ_API_KEY"), false, `${file} must not reference VITE_GROQ_API_KEY`);
    assert.equal(/gsk_[A-Za-z0-9]{20,}/.test(text), false, `${file} must not contain a Groq API key`);
    assert.equal(text.includes("dangerouslyAllowBrowser"), false, `${file} must not use dangerouslyAllowBrowser`);
  }
});

test("AI-assisted listing integrates seamlessly with proximity discovery and sorting", () => {
  const aiListing: ListingType = {
    id: 901,
    created_at: "2026-12-06T10:00:00Z",
    seller_id: "11111111-1111-1111-1111-111111111111",
    title: "Dried Rice Husks in Sacks",
    type: "Rice Byproduct",
    description: "Harvest rice husks stored dry in sacks for composting or mulch.",
    price: 35,
    quality: "Appears dry",
    status: "active",
    image_url: null,
    estimated_weight_kg: 12,
    stock_on_hand: 20,
    stock_reserved: 0,
    stock_sold: 0,
    measurement_unit: "sack",
    stock_updated_at: null,
  };
  const farListing: ListingType = {
    ...aiListing,
    id: 902,
    title: "Bayugan Coconut Husks",
    type: "Coconut Byproduct",
  };
  const localities = new Map<number, ListingPublicLocality>([
    [
      901,
      {
        listing_id: 901,
        pickup_locality: "Butuan City",
        pickup_locality_type: "city",
        pickup_province: "Agusan del Norte",
        publicly_confirmed: true,
      },
    ],
    [
      902,
      {
        listing_id: 902,
        pickup_locality: "Bayugan City",
        pickup_locality_type: "city",
        pickup_province: "Agusan del Sur",
        publicly_confirmed: true,
      },
    ],
  ]);

  const results = applyProximityDiscovery([farListing, aiListing], {
    buyerPoint: { latitude: 8.947, longitude: 125.515 },
    localityByListingId: localities,
    sort: "nearest",
    maxDistanceKm: 10,
  });

  assert.deepEqual(
    results.map((item) => item.listing.id),
    [901],
    "AI-assisted listing in Butuan must appear first and satisfy Within 10 km filter for a Butuan Buyer",
  );
});
