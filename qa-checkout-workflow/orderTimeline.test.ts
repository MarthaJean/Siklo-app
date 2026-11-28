import assert from "node:assert/strict";
import test from "node:test";
import { orderTimeline, paymentTimelineEvents } from "../src/pages/hometab/utils/orderTimeline.ts";
import type { FulfillmentOrder } from "../src/services/ordersService.ts";
import type { OrderEvent } from "../src/services/paymentService.ts";

const base = (overrides: Partial<FulfillmentOrder> = {}) => ({
  fulfillment_method: "seller_delivery",
  fulfillment_status: "pending_acceptance",
  created_at: "2026-11-24T10:00:00Z",
  accepted_at: null,
  preparing_at: null,
  dispatched_at: null,
  delivered_at: null,
  completed_at: null,
  cancelled_at: null,
  declined_at: null,
  ...overrides,
}) as FulfillmentOrder;

const event = (name: string, created_at: string): OrderEvent => ({ event: name, created_at, actor_role: "system", note: null });

test("pending order has a current placed stage and no invented future timestamps", () => {
  const steps = orderTimeline(base());
  assert.equal(steps[0]?.state, "current");
  assert.equal(steps[0]?.timestamp, "2026-11-24T10:00:00Z");
  assert.ok(steps.slice(1).every((step) => step.state === "upcoming" && step.timestamp === null));
});

test("delivery and pickup follow their own persisted stages", () => {
  const accepted = orderTimeline(base({ fulfillment_status: "accepted", accepted_at: "2026-11-24T11:00:00Z" }));
  assert.equal(accepted[0]?.state, "complete");
  assert.equal(accepted[1]?.state, "current");
  const pickup = orderTimeline(base({ fulfillment_method: "buyer_pickup", fulfillment_status: "preparing" }));
  assert.ok(pickup.some((step) => step.key === "ready_for_pickup"));
  assert.ok(!pickup.some((step) => step.key === "in_transit"));
});

test("closed orders show recorded history and outcome without upcoming stages", () => {
  const steps = orderTimeline(base({ fulfillment_status: "declined", declined_at: "2026-11-24T12:00:00Z" }));
  assert.deepEqual(steps.map((step) => step.key), ["placed", "declined"]);
  assert.equal(steps[1]?.state, "current");
  assert.equal(steps[1]?.timestamp, "2026-11-24T12:00:00Z");
});

test("missing historical stage dates remain unrecorded, while payment events stay separate", () => {
  const events = [event("placed", "2026-11-24T10:00:00Z"), event("cod_collected", "2026-11-24T13:00:00Z")];
  const steps = orderTimeline(base({ fulfillment_status: "completed", completed_at: "2026-11-24T14:00:00Z" }), events);
  assert.equal(steps.find((step) => step.key === "accepted")?.state, "unrecorded");
  assert.ok(!steps.some((step) => step.key === "cod_collected"));
  assert.deepEqual(paymentTimelineEvents(events).map((entry) => entry.event), ["cod_collected"]);
});
