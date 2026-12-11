import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  createHostedListingHandler,
  createHostedTranslateHandler,
  MAX_HOSTED_LISTING_BODY_BYTES,
} from "../server/hostedAi.ts";
import { createRateLimiter } from "../server/rateLimit.ts";
import { POST as listingRoute } from "../api/ai/listing-suggestions.ts";
import { POST as translateRoute } from "../api/ai/translate.ts";

const env = () => ({
  groqApiKey: "test-groq-key",
  groqModel: "qwen/qwen3.8-27b",
  supabaseUrl: "https://example.supabase.co",
  supabaseAnonKey: "anon",
});

const suggestion = {
  title: "Dried rice husk",
  category: "Agricultural Residue",
  description: "Dry rice husk suitable for composting.",
  quality: "Dry",
  unit: "sack",
};

const fakeFetch = (role: string, calls: string[] = []): typeof fetch =>
  (async (input: unknown) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: `user-${role}`, app_metadata: { role } });
    }
    const content = calls.length && url.includes("groq") ? JSON.stringify(suggestion) : "";
    return Response.json({ choices: [{ message: { content } }] });
  }) as typeof fetch;

const post = (body: unknown, token: string | null = "token") =>
  new Request("https://siklo.test/api/ai", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("hosted routes reject anonymous callers before contacting any provider", async () => {
  for (const route of [listingRoute, translateRoute]) {
    const response = await route(post({ description: "rice husk", text: "hi", targetLocale: "fil" }, null));
    assert.equal(response.status, 401);
    assert.match(response.headers.get("content-type") ?? "", /application\/json/);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("hosted listing generation is Seller-only and never calls the provider for a Buyer", async () => {
  const calls: string[] = [];
  const handler = createHostedListingHandler(env, { fetchImpl: fakeFetch("1", calls) });
  const response = await handler(post({ description: "Dried rice husk in sacks" }));
  assert.equal(response.status, 403);
  assert.ok(calls.every((url) => !url.includes("groq")));
});

test("hosted listing generation returns a validated suggestion for a Seller without leaking the key", async () => {
  const handler = createHostedListingHandler(env, { fetchImpl: fakeFetch("2") });
  const response = await handler(post({ description: "Dried rice husk in sacks" }));
  const text = await response.text();
  assert.equal(response.status, 200, text);
  assert.equal(JSON.parse(text).inputMode, "description_only");
  assert.ok(!text.includes("test-groq-key"));
});

test("hosted endpoints enforce body size limits and reject other methods", async () => {
  const listing = createHostedListingHandler(env, { fetchImpl: fakeFetch("2") });
  const huge = await listing(post(`{"description":"${"a".repeat(MAX_HOSTED_LISTING_BODY_BYTES)}"}`));
  assert.equal(huge.status, 413);
  assert.equal((await listing(new Request("https://siklo.test/api/ai"))).status, 405);

  const translate = createHostedTranslateHandler(env, { fetchImpl: fakeFetch("1") });
  assert.equal((await translate(post({ text: "a".repeat(30_000), targetLocale: "fil" }))).status, 413);
  assert.equal((await translate(post("not json"))).status, 400);
});

test("hosted listing generation rate limits each user", async () => {
  const calls: string[] = [];
  const handler = createHostedListingHandler(env, {
    fetchImpl: fakeFetch("2", calls),
    rateLimit: createRateLimiter({ limit: 2, windowMs: 60_000 }),
  });
  const statuses: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    statuses.push((await handler(post({ description: "Dried rice husk in sacks" }))).status);
  }
  assert.deepEqual(statuses, [200, 200, 429]);
  assert.equal(calls.filter((url) => url.includes("groq")).length, 2);
});

test("rate limiter separates users and recovers after the window", () => {
  let clock = 0;
  const check = createRateLimiter({ limit: 1, windowMs: 1000, now: () => clock });
  assert.equal(check("a").allowed, true);
  assert.equal(check("a").allowed, false);
  assert.equal(check("b").allowed, true);
  clock = 1001;
  assert.equal(check("a").allowed, true);
});

test("the SPA rewrite never captures API routes", () => {
  const config = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  const source = new RegExp(`^${config.rewrites[0].source}$`);
  assert.equal(source.test("/api/ai/translate"), false);
  assert.equal(source.test("/api/ai/listing-suggestions"), false);
  assert.equal(source.test("/mylistings"), true);
  assert.equal(source.test("/"), true);
});
