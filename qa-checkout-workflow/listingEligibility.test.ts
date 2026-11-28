import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeEligibilityRows,
  partitionItemsByEligibility,
} from "../src/services/listingEligibilityCore.ts";
import { selectedDeliveryFeeTotal } from "../src/services/deliveryCore.ts";

const eligibility = normalizeEligibilityRows([
  {
    listing_id: 35,
    is_eligible: true,
    reason_code: "eligible",
    reason_message: null,
  },
  {
    listing_id: 11,
    is_eligible: false,
    reason_code: "seller_not_eligible",
    reason_message: "Demo or legacy listing - available for browsing only.",
  },
  {
    listing_id: 19,
    is_eligible: false,
    reason_code: "seller_not_eligible",
    reason_message: "Demo or legacy listing - available for browsing only.",
  },
], [35, 11, 19]);

test("verified Seller listing is eligible while Admin and Buyer legacy listings are not", () => {
  assert.equal(eligibility[35].isEligible, true);
  assert.equal(eligibility[11].reasonCode, "seller_not_eligible");
  assert.equal(eligibility[19].reasonCode, "seller_not_eligible");
});

test("mixed cart partitions eligible checkout items without silently deleting legacy items", () => {
  const cart = [
    { id: "listing-35", listingId: 35, quantity: 1 },
    { id: "listing-11", listingId: 11, quantity: 2 },
    { id: "listing-19", listingId: 19, quantity: 1 },
  ];
  const result = partitionItemsByEligibility(cart, eligibility);

  assert.deepEqual(result.eligible.map((item) => item.id), ["listing-35"]);
  assert.deepEqual(result.unavailable.map((item) => item.id), ["listing-11", "listing-19"]);
  assert.equal(cart.length, 3, "partitioning must not mutate or remove cart products");
});

test("a missing eligibility response fails closed", () => {
  const normalized = normalizeEligibilityRows([], [999]);
  assert.equal(normalized[999].isEligible, false);
  assert.equal(normalized[999].reasonCode, "eligibility_unavailable");
});

test("failed or missing quotation is not presented as a zero transportation fee", () => {
  assert.equal(selectedDeliveryFeeTotal(undefined, {}), null);
  assert.equal(selectedDeliveryFeeTotal([], {}), null);
});

test("only an actual selected Buyer Pickup option produces a zero fee", () => {
  const groups = [{
    seller_id: "seller-1",
    options: [{ method: "buyer_pickup", fee: 0 }],
  }];
  assert.equal(
    selectedDeliveryFeeTotal(groups, { "seller-1": "buyer_pickup|" }),
    0,
  );
  assert.equal(selectedDeliveryFeeTotal(groups, {}), null);
});

test("Seller without a vehicle remains eligible for backend-provided pickup", () => {
  const groups = [{
    seller_id: "seller-without-vehicle",
    options: [{ method: "buyer_pickup", fee: 0 }],
  }];
  assert.equal(
    selectedDeliveryFeeTotal(groups, { "seller-without-vehicle": "buyer_pickup|" }),
    0,
  );
});
