import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { isInPhilippines } from "../src/utils/philippineBounds.ts";

test("address lookups outside the Philippines are rejected", () => {
  assert.equal(isInPhilippines(8.75611, 125.7675), true); // Bayugan City
  assert.equal(isInPhilippines(14.5995, 120.9842), true); // Manila
  assert.equal(isInPhilippines(40.7, -74.0), false); // a landmark matched in the US
  assert.equal(isInPhilippines(1.35, 103.8), false);
  assert.equal(isInPhilippines(Number.NaN, 125), false);
});

test("the shared geocoding call applies the guard and checkout ignores the free-text landmark", () => {
  const service = fs.readFileSync("src/services/deliveryService.ts", "utf8");
  assert.match(service, /geocodeAddress[\s\S]{0,700}isInPhilippines\(/);
  const cart = fs.readFileSync("src/pages/hometab/CartView.vue", "utf8");
  const resolver = cart.slice(cart.indexOf("const resolveDestinationPoint"), cart.indexOf("const loadSellerPickupAreas"));
  assert.ok(!/buildAddressQuery\(selection\)/.test(resolver));
});
