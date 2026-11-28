import assert from "node:assert/strict";
import test from "node:test";
import {
  availableBuyerActions,
  availableSellerActions,
  computeCodSplit,
} from "../src/services/paymentCore.ts";
import type { OrderPaymentSummary } from "../src/services/paymentCore.ts";

const codPayment = (overrides: Partial<OrderPaymentSummary> = {}): OrderPaymentSummary => ({
  payment_method: "cod",
  is_simulation: true,
  total_amount: 1200,
  required_initial_amount: 240,
  paid_amount: 240,
  outstanding_balance: 960,
  payment_reference: "SIKLO-SIM-TEST",
  status: "down_payment_recorded",
  paid_at: null,
  refunded_at: null,
  ...overrides,
});

const order = (status: string, method = "seller_delivery", extra: Record<string, unknown> = {}) => ({
  fulfillment_status: status,
  fulfillment_method: method,
  is_legacy: false,
  cod_collected_at: null,
  ...extra,
});

test("COD split: approved example is exactly 20% of goods plus transportation", () => {
  const split = computeCodSplit(1200);
  assert.equal(split.deposit, 240);
  assert.equal(split.balance, 960);
  assert.equal(split.deposit + split.balance, split.total);
});

test("COD split: centavo rounding keeps deposit + balance equal to total", () => {
  for (const total of [431.83, 454.83, 0.05, 33.33, 1000.01, 99999.99]) {
    const split = computeCodSplit(total);
    assert.equal(
      Math.round(split.deposit * 100) + Math.round(split.balance * 100),
      Math.round(total * 100),
      `split mismatch for ${total}`,
    );
  }
});

test("COD split: odd centavo totals round the deposit to nearest centavo", () => {
  // 431.83 * 0.2 = 86.366 -> 86.37 deposit, 345.46 balance
  const split = computeCodSplit(431.83);
  assert.equal(split.deposit, 86.37);
  assert.equal(split.balance, 345.46);
});

test("seller lifecycle: delivery order exposes only the next valid action", () => {
  const steps: Array<[string, string]> = [
    ["pending_acceptance", "accept"],
    ["accepted", "start_preparing"],
    ["preparing", "mark_out_for_delivery"],
    ["in_transit", "mark_delivered"],
  ];
  for (const [status, expected] of steps) {
    const actions = availableSellerActions(order(status), codPayment()).map((a) => a.action);
    assert.ok(actions.includes(expected as never), `${status} should offer ${expected}`);
    assert.ok(!actions.includes("mark_ready_for_pickup"), `${status} must not offer pickup action`);
  }
  // Decline always requires a reason.
  const decline = availableSellerActions(order("pending_acceptance"), null).find((a) => a.action === "decline");
  assert.equal(decline?.requiresReason, true);
});

test("seller lifecycle: pickup order never offers delivery actions", () => {
  const preparing = availableSellerActions(order("preparing", "buyer_pickup"), null).map((a) => a.action);
  assert.deepEqual(preparing, ["mark_ready_for_pickup"]);
  const ready = availableSellerActions(order("ready_for_pickup", "buyer_pickup"), null).map((a) => a.action);
  assert.deepEqual(ready, ["mark_handed_over"]);
});

test("seller cannot record COD collection before handover or twice", () => {
  assert.deepEqual(availableSellerActions(order("in_transit"), codPayment()), [
    { action: "mark_delivered", label: "Mark Delivered", icon: "mdi-truck-check-outline", color: "primary" },
  ]);
  const awaiting = availableSellerActions(order("awaiting_confirmation"), codPayment()).map((a) => a.action);
  assert.deepEqual(awaiting, ["record_cod_collection"]);
  const collected = availableSellerActions(
    order("awaiting_confirmation", "seller_delivery", { cod_collected_at: "2026-11-24T00:00:00Z" }),
    codPayment(),
  );
  assert.deepEqual(collected, []);
});

test("no seller actions on completed, cancelled, or declined orders", () => {
  for (const status of ["completed", "cancelled", "declined"]) {
    assert.deepEqual(availableSellerActions(order(status), codPayment()), []);
  }
});

test("legacy orders never offer COD collection", () => {
  const legacy = order("awaiting_confirmation", "seller_delivery", { is_legacy: true });
  assert.deepEqual(availableSellerActions(legacy, null), []);
});

test("buyer can cancel only while pending, with a reason", () => {
  const pending = availableBuyerActions(order("pending_acceptance"), null);
  assert.equal(pending[0]?.action, "cancel");
  assert.equal(pending[0]?.requiresReason, true);
  for (const status of ["accepted", "preparing", "in_transit", "completed", "cancelled"]) {
    assert.ok(
      !availableBuyerActions(order(status), codPayment()).some((a) => a.action === "cancel"),
      `${status} must not be cancellable`,
    );
  }
});

test("buyer receipt confirmation is blocked until COD balance is collected", () => {
  const awaiting = order("awaiting_confirmation");
  assert.deepEqual(availableBuyerActions(awaiting, codPayment()), []);
  const collected = order("awaiting_confirmation", "seller_delivery", { cod_collected_at: "2026-11-24T00:00:00Z" });
  assert.equal(availableBuyerActions(collected, codPayment())[0]?.action, "confirm_receipt");
  const ewallet = codPayment({ payment_method: "ewallet", status: "fully_paid", paid_amount: 1200, outstanding_balance: 0 });
  assert.equal(availableBuyerActions(awaiting, ewallet)[0]?.action, "confirm_receipt");
});

test("buyer cannot confirm receipt before the handover state", () => {
  for (const status of ["pending_acceptance", "accepted", "preparing", "in_transit", "ready_for_pickup"]) {
    assert.ok(
      !availableBuyerActions(order(status), codPayment()).some((a) => a.action === "confirm_receipt"),
      `${status} must not allow receipt confirmation`,
    );
  }
});
