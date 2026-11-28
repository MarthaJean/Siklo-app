import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  aggregateBestSellers,
  pesosToCentavos,
  statusCounts,
  filterOrdersByField,
  resolveDateBounds,
  eligibleCompletedOrders,
  completedSalesSeries,
  periodComparisonPercent,
  missingCompletedTimestampCount,
  soldQuantityByListing,
} from "../src/services/sellerAnalyticsCore.ts";

const order = (overrides: Record<string, unknown> = {}) => ({
  id: "order-1",
  buyer_id: "buyer-1",
  seller_id: "seller-1",
  request_id: "request-1",
  fulfillment_method: "seller_delivery",
  fulfillment_status: "completed",
  courier_status: null,
  destination_locality: null,
  destination_province: null,
  destination_latitude: null,
  destination_longitude: null,
  road_distance_km: null,
  goods_subtotal: "125.50",
  delivery_fee: "40.25",
  total_amount: "165.75",
  quotation_snapshot: {},
  created_at: "2026-11-20T01:00:00Z",
  is_legacy: false,
  buyer_display_name: null,
  seller_display_name: null,
  destination_barangay: null,
  destination_landmark: null,
  delivery_instructions: null,
  road_duration_minutes: null,
  accepted_at: null,
  preparing_at: null,
  dispatched_at: null,
  delivered_at: null,
  completed_at: "2026-11-20T02:00:00Z",
  cancelled_at: null,
  declined_at: null,
  cancellation_reason: null,
  decline_reason: null,
  cod_collected_at: null,
  fulfillment_order_items: [{
    listing_id: 7,
    quantity: 3,
    unit_price: 41.83,
    listings: { id: 7, title: "Rice Husk", image_url: null, price: 99, measurement_unit: "sack" },
  }],
  ...overrides,
}) as any;

test("analytics uses integer centavos and keeps goods, fee, and total separate", () => {
  assert.equal(pesosToCentavos("125.50"), 12550);
  assert.equal(pesosToCentavos("40.25"), 4025);
  assert.equal(pesosToCentavos("165.75"), 16575);
});

test("best sellers use persisted item quantities and prices only", () => {
  const result = aggregateBestSellers([order()], "all");
  assert.equal(result[0].listingId, 7);
  assert.equal(result[0].quantity, 3);
  assert.equal(result[0].unit, "sack");
  assert.equal(result[0].cents, 12549);
  assert.equal(result[0].title, "Rice Husk");
});

test("best sellers separate mixed units and rank by selected metric", () => {
  const mixedUnitOrder = order({
    fulfillment_order_items: [
      { listing_id: 7, quantity: 3, unit_price: 41.83, listings: { id: 7, title: "Rice Husk", measurement_unit: "sack" } },
      { listing_id: 7, quantity: 20, unit_price: 2, listings: { id: 7, title: "Rice Husk", measurement_unit: "kg" } },
      { listing_id: 8, quantity: 4, unit_price: 30, listings: { id: 8, title: "Coir", measurement_unit: "bundle" } },
    ],
  });
  const quantityRanked = aggregateBestSellers([mixedUnitOrder], "quantity");
  assert.deepEqual(quantityRanked.slice(0, 3).map((item) => [item.listingId, item.unit, item.quantity]), [
    [8, "bundle", 4],
    [7, "kg", 20],
    [7, "sack", 3],
  ]);
  const valueRanked = aggregateBestSellers([mixedUnitOrder], "value");
  assert.deepEqual(valueRanked.slice(0, 2).map((item) => [item.listingId, item.unit]), [[7, "sack"], [8, "bundle"]]);
});

test("status cohort groups closed orders and uses received-order shares", () => {
  const counts = statusCounts([
    order({ fulfillment_status: "pending_acceptance" }),
    order({ id: "order-2", fulfillment_status: "preparing" }),
    order({ id: "order-3", fulfillment_status: "awaiting_confirmation" }),
    order({ id: "order-4", fulfillment_status: "completed" }),
    order({ id: "order-5", fulfillment_status: "cancelled" }),
    order({ id: "order-6", fulfillment_status: "declined" }),
  ]);
  assert.deepEqual(counts.map(({ status, label }) => [status, label]), [
    ["pending", "Pending Seller acceptance"],
    ["active", "Active fulfillment"],
    ["awaiting", "Awaiting Buyer confirmation"],
    ["completed", "Completed"],
    ["closed", "Cancelled / Declined"],
  ]);
  assert.deepEqual(counts.map(({ count, share }) => [count, share]), [
    [1, 1 / 6],
    [1, 1 / 6],
    [1, 1 / 6],
    [1, 1 / 6],
    [2, 2 / 6],
  ]);
});

test("Manila date ranges use inclusive calendar days and exclusive next-midnight boundary", () => {
  const now = new Date("2026-11-26T12:00:00+08:00");
  const bounds = resolveDateBounds("7d", now)!;
  const rows = [
    order({ id: "before", created_at: "2026-11-19T15:59:59Z" }),
    order({ id: "start", created_at: "2026-11-19T16:00:00Z" }),
    order({ id: "today", created_at: "2026-11-26T15:59:59Z" }),
    order({ id: "future", created_at: "2026-11-26T16:00:00Z" }),
  ];
  assert.deepEqual(filterOrdersByField(rows as any, "created_at", bounds).map((item) => item.id), ["start", "today"]);
});

test("this month and custom ranges validate Manila calendar dates", () => {
  const now = new Date("2026-11-26T15:00:00Z");
  const month = resolveDateBounds("month", now)!;
  assert.equal(month.start?.toISOString(), "2026-10-31T16:00:00.000Z");
  assert.equal(month.end?.toISOString(), "2026-11-26T16:00:00.000Z");
  const custom = resolveDateBounds("custom", now, "2026-10-31", "2026-11-02")!;
  assert.equal(custom.start?.toISOString(), "2026-10-30T16:00:00.000Z");
  assert.equal(custom.end?.toISOString(), "2026-11-02T16:00:00.000Z");
  assert.equal(resolveDateBounds("custom", now, "2026-02-31", "2026-03-01"), null);
  assert.equal(resolveDateBounds("custom", now, "2026-11-03", "2026-11-02"), null);
  assert.equal(resolveDateBounds("custom", now, "2026-11-26", "2026-11-27"), null);
});

test("completed-period metrics filter by completed_at and exclude missing or invalid timestamps", () => {
  const bounds = resolveDateBounds("custom", new Date("2026-11-30T12:00:00+08:00"), "2026-11-20", "2026-11-26")!;
  const eligible = order({ created_at: "2026-10-01T00:00:00Z", completed_at: "2026-11-20T16:00:00Z" });
  const noCompletion = order({ id: "missing", completed_at: null });
  const invalidCompletion = order({ id: "invalid", completed_at: "invalid" });
  const outsideCompletion = order({ id: "outside", completed_at: "2026-11-27T00:00:00Z" });
  assert.deepEqual(eligibleCompletedOrders([eligible, noCompletion, invalidCompletion, outsideCompletion] as any, bounds).map((item) => item.id), ["order-1"]);
  const series = completedSalesSeries([eligible, noCompletion, invalidCompletion] as any, bounds);
  assert.equal(series.reduce((sum, point) => sum + point.cents, 0), 12550);
  assert.equal(series.reduce((sum, point) => sum + point.orders, 0), 1);
  assert.equal(series.find((point) => point.key === "2026-11-20")?.label, "Nov 20");
  assert.equal(missingCompletedTimestampCount([eligible, noCompletion, invalidCompletion] as any), 2);
});

test("comparison uses the immediately preceding equal-length period, never period halves", () => {
  assert.equal(periodComparisonPercent(15000, 10000), 50);
  assert.equal(periodComparisonPercent(0, 10000), -100);
  assert.equal(periodComparisonPercent(10000, 0), null);
  assert.equal(periodComparisonPercent(10000, Number.NaN), null);
  const bounds = resolveDateBounds("7d", new Date("2026-11-26T12:00:00+08:00"))!;
  assert.equal(bounds.start!.getTime() - bounds.previousStart!.getTime(), 7 * 86400000);
  assert.equal(bounds.end!.getTime() - bounds.previousEnd!.getTime(), 7 * 86400000);
});

test("zero and historical periods do not fabricate completion metrics or sales", () => {
  const noSalesBounds = resolveDateBounds("custom", new Date("2026-11-30T12:00:00+08:00"), "2026-11-01", "2026-11-07")!;
  const incomplete = order({ fulfillment_status: "preparing", completed_at: null });
  const emptySeries = completedSalesSeries([incomplete] as any, noSalesBounds);
  assert.equal(emptySeries.reduce((sum, point) => sum + point.cents + point.orders, 0), 0);

  const historyBounds = resolveDateBounds("all", new Date("2026-11-30T12:00:00+08:00"))!;
  const historical = order({ completed_at: "2025-01-15T12:00:00Z", created_at: "2025-01-01T00:00:00Z" });
  const series = completedSalesSeries([historical, order({ id: "missing", completed_at: null })] as any, historyBounds);
  assert.equal(series.reduce((sum, point) => sum + point.cents, 0), 12550);
  assert.equal(series.reduce((sum, point) => sum + point.orders, 0), 1);
});

test("selected-period inventory sales count all persisted items by listing", () => {
  const multiItem = order({
    fulfillment_order_items: [
      { listing_id: 7, quantity: 3, unit_price: 10, listings: { id: 7, title: "Rice Husk", measurement_unit: "sack" } },
      { listing_id: 7, quantity: 2, unit_price: 10, listings: { id: 7, title: "Rice Husk", measurement_unit: "sack" } },
      { listing_id: 8, quantity: 4, unit_price: 10, listings: { id: 8, title: "Coir", measurement_unit: "bundle" } },
    ],
  });
  const sold = soldQuantityByListing([multiItem] as any);
  assert.equal(sold.get(7), 5);
  assert.equal(sold.get(8), 4);
});

test("analytics page is seller-only and discloses checkout attribution limits", () => {
  const source = readFileSync(new URL("../src/pages/seller/SellerAnalytics.vue", import.meta.url), "utf8");
  const mascot = readFileSync(new URL("../src/pages/seller/SellerAnalyticsMascot.vue", import.meta.url), "utf8");
  const service = readFileSync(new URL("../src/services/sellerAnalyticsService.ts", import.meta.url), "utf8");
  const sidebar = readFileSync(new URL("../src/components/common/sideBar/Sidebar.vue", import.meta.url), "utf8");
  assert.match(source, /payment, down-payment, and refund amounts cannot be allocated to this Seller/);
  assert.match(source, /Payment amounts are simulated\. No real money is transferred through SIKLO\./);
  assert.match(source, /Current inventory only/);
  assert.match(mascot, /prefers-reduced-motion/);
  assert.match(source, /fetchSellerAnalyticsOrders/);
  assert.match(service, /\.eq\("seller_id", sellerId\)/);
  assert.doesNotMatch(service, /destination_(?:locality|latitude|longitude)|buyer_email|phone/);
  assert.match(source, /This month/);
  assert.match(source, /Custom dates/);
  assert.doesNotMatch(sidebar, /title: "Add Listing"/);
  assert.match(sidebar, /title: "Seller Dashboard"[\s\S]*title: "Analytics"[\s\S]*title: "My Listings"[\s\S]*title: "Orders & Transactions"[\s\S]*title: "Messages"/);
  assert.match(sidebar, /group\.title === 'My account'[\s\S]*NotificationBell/);
});
