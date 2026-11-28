import type { FulfillmentOrder, OrderItem, OrderListing } from "@/services/ordersService";

export type AnalyticsRange = "7d" | "30d" | "90d" | "month" | "custom" | "all";
export type DateBounds = { start: Date | null; end: Date | null; previousStart: Date | null; previousEnd: Date | null };
export type AnalyticsOrderItem = Pick<OrderItem, "listing_id" | "quantity" | "unit_price"> & {
  listings: Pick<OrderListing, "id" | "title" | "image_url" | "measurement_unit"> | null;
};
export type AnalyticsOrder = Pick<
  FulfillmentOrder,
  | "id"
  | "buyer_id"
  | "seller_id"
  | "request_id"
  | "fulfillment_method"
  | "fulfillment_status"
  | "goods_subtotal"
  | "delivery_fee"
  | "total_amount"
  | "created_at"
  | "completed_at"
> & { fulfillment_order_items: AnalyticsOrderItem[] };
export type AnalyticsListing = {
  id: number;
  title: string | null;
  type: string | null;
  status: string | null;
  image_url: string | null;
  price: number | null;
  stock_on_hand: number | null;
  stock_reserved: number;
  stock_sold: number;
  measurement_unit: string | null;
  archived_at?: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export const pesosToCentavos = (value: number | string | null | undefined): number =>
  Math.round((Number(value ?? 0) || 0) * 100);
export const centavosToPesos = (value: number): number => value / 100;
export const formatPhpCentavos = (value: number): string =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2 })
    .format(centavosToPesos(value));

export const manilaDateParts = (date: Date): { y: number; m: number; d: number } => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
};

const manilaMidnight = (year: number, month: number, day: number): Date =>
  new Date(Date.UTC(year, month - 1, day) - MANILA_OFFSET_MS);

export const resolveDateBounds = (
  range: AnalyticsRange,
  now = new Date(),
  customStart?: string,
  customEnd?: string,
): DateBounds | null => {
  if (range === "all") return { start: null, end: null, previousStart: null, previousEnd: null };
  const today = manilaDateParts(now);
  let start: Date;
  let end: Date;
  if (range === "custom") {
    if (!customStart || !customEnd || !/^\d{4}-\d{2}-\d{2}$/.test(customStart) || !/^\d{4}-\d{2}-\d{2}$/.test(customEnd)) return null;
    const [sy, sm, sd] = customStart.split("-").map(Number);
    const [ey, em, ed] = customEnd.split("-").map(Number);
    const validDate = (year: number, month: number, day: number) => {
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    };
    if (!validDate(sy, sm, sd) || !validDate(ey, em, ed)) return null;
    start = manilaMidnight(sy, sm, sd);
    end = manilaMidnight(ey, em, ed + 1);
    const tomorrow = manilaMidnight(today.y, today.m, today.d + 1);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start || end > tomorrow) return null;
  } else {
    end = manilaMidnight(today.y, today.m, today.d + 1);
    if (range === "month") {
      start = manilaMidnight(today.y, today.m, 1);
    } else {
      const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
      start = new Date(end.getTime() - days * DAY_MS);
    }
  }
  const duration = end.getTime() - start.getTime();
  return { start, end, previousStart: new Date(start.getTime() - duration), previousEnd: start };
};

export const filterOrdersByField = (
  orders: AnalyticsOrder[],
  field: "created_at" | "completed_at",
  bounds: DateBounds,
): AnalyticsOrder[] => orders.filter((order) => {
  const raw = order[field];
  if (!raw) return false;
  const time = new Date(raw).getTime();
  return Number.isFinite(time) &&
    (bounds.start === null || time >= bounds.start.getTime()) &&
    (bounds.end === null || time < bounds.end.getTime());
});

export const filterOrdersByRange = (
  orders: AnalyticsOrder[],
  range: AnalyticsRange,
  now = new Date(),
  customStart?: string,
  customEnd?: string,
): AnalyticsOrder[] => {
  const bounds = resolveDateBounds(range, now, customStart, customEnd);
  return bounds ? filterOrdersByField(orders, "created_at", bounds) : [];
};

export const eligibleCompletedOrders = (
  orders: AnalyticsOrder[],
  bounds: DateBounds,
): AnalyticsOrder[] => filterOrdersByField(orders, "completed_at", bounds)
  .filter((order) => order.fulfillment_status === "completed");

export const missingCompletedTimestampCount = (orders: AnalyticsOrder[]): number =>
  orders.filter((order) => order.fulfillment_status === "completed" &&
    (!order.completed_at || !Number.isFinite(new Date(order.completed_at).getTime()))).length;

export type SalesPoint = { key: string; label: string; cents: number; orders: number };
const dayKey = (date: Date) => {
  const { y, m, d } = manilaDateParts(date);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
const monthKey = (date: Date) => {
  const { y, m } = manilaDateParts(date);
  return `${y}-${String(m).padStart(2, "0")}`;
};

export const completedSalesSeries = (
  orders: AnalyticsOrder[],
  bounds: DateBounds,
  now = new Date(),
): SalesPoint[] => {
  const completed = eligibleCompletedOrders(orders, bounds);
  let keys: string[] = [];
  const days = bounds.start && bounds.end ? Math.ceil((bounds.end.getTime() - bounds.start.getTime()) / DAY_MS) : null;
  if (!bounds.start || !bounds.end) {
    const dates = completed.map((order) => new Date(order.completed_at as string));
    if (!dates.length) return [];
    const earliest = dates.reduce((a, b) => a < b ? a : b);
    let cursor = new Date(Date.UTC(manilaDateParts(earliest).y, manilaDateParts(earliest).m - 1, 1) - MANILA_OFFSET_MS);
    const final = new Date(Date.UTC(manilaDateParts(now).y, manilaDateParts(now).m - 1, 1) - MANILA_OFFSET_MS);
    while (cursor <= final) {
      keys.push(monthKey(cursor));
      cursor = new Date(Date.UTC(manilaDateParts(cursor).y, manilaDateParts(cursor).m, 1) - MANILA_OFFSET_MS);
    }
  } else if (days !== null && days <= 90) {
    for (let cursor = bounds.start; cursor < bounds.end; cursor = new Date(cursor.getTime() + DAY_MS)) keys.push(dayKey(cursor));
  } else if (bounds.start && bounds.end) {
    let cursor = new Date(Date.UTC(manilaDateParts(bounds.start).y, manilaDateParts(bounds.start).m - 1, 1) - MANILA_OFFSET_MS);
    while (cursor < bounds.end) {
      keys.push(monthKey(cursor));
      cursor = new Date(Date.UTC(manilaDateParts(cursor).y, manilaDateParts(cursor).m, 1) - MANILA_OFFSET_MS);
    }
  }
  const monthly = !bounds.start || (days !== null && days > 90);
  const values = new Map(keys.map((key) => [key, { cents: 0, orders: 0 }]));
  for (const order of completed) {
    const date = new Date(order.completed_at as string);
    const key = monthly ? monthKey(date) : dayKey(date);
    const bucket = values.get(key);
    if (!bucket) continue;
    bucket.cents += pesosToCentavos(order.goods_subtotal);
    bucket.orders += 1;
  }
  return keys.map((key) => ({
    key,
    label: monthly
      ? new Date(`${key}-01T12:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", year: "2-digit" })
      : new Date(`${key}T12:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" }),
    ...(values.get(key) || { cents: 0, orders: 0 }),
  }));
};

export type StatusKey = "pending" | "active" | "awaiting" | "completed" | "closed";
export type StatusCount = { status: StatusKey; label: string; count: number; share: number };
export const STATUS_GROUPS: Array<{ status: StatusKey; label: string }> = [
  { status: "pending", label: "Pending Seller acceptance" },
  { status: "active", label: "Active fulfillment" },
  { status: "awaiting", label: "Awaiting Buyer confirmation" },
  { status: "completed", label: "Completed" },
  { status: "closed", label: "Cancelled / Declined" },
];

export const statusCounts = (orders: AnalyticsOrder[]): StatusCount[] => {
  const counts = new Map<StatusKey, number>(STATUS_GROUPS.map(({ status }) => [status, 0]));
  for (const order of orders) {
    const current = order.fulfillment_status;
    const group: StatusKey = current === "pending_acceptance" || current === "pending_coordination"
      ? "pending"
      : current === "awaiting_confirmation"
        ? "awaiting"
        : current === "completed"
          ? "completed"
          : current === "cancelled" || current === "declined"
            ? "closed"
              : "active";
    counts.set(group, (counts.get(group) || 0) + 1);
  }
  const total = orders.length;
  return STATUS_GROUPS.map(({ status, label }) => {
    const count = counts.get(status) || 0;
    return { status, label, count, share: total ? count / total : 0 };
  });
};

export type BestSeller = {
  listingId: number;
  title: string;
  imageUrl: string | null;
  unit: string;
  quantity: number;
  cents: number;
};
export const aggregateBestSellers = (
  orders: AnalyticsOrder[],
  sort: "value" | "quantity" = "value",
): BestSeller[] => {
  const map = new Map<string, BestSeller>();
  for (const order of orders) {
    if (order.fulfillment_status !== "completed" || !order.completed_at || !Number.isFinite(new Date(order.completed_at).getTime())) continue;
    for (const item of order.fulfillment_order_items || []) {
      const listingId = Number(item.listing_id);
      const unit = item.listings?.measurement_unit?.trim() || "Unit unavailable";
      const key = `${listingId}:${unit}`;
      const current = map.get(key) || {
        listingId,
        title: item.listings?.title || `Listing #${listingId}`,
        imageUrl: item.listings?.image_url || null,
        unit,
        quantity: 0,
        cents: 0,
      };
      current.quantity += Number(item.quantity || 0);
      current.cents += pesosToCentavos(item.unit_price) * Number(item.quantity || 0);
      map.set(key, current);
    }
  }
  const products = Array.from(map.values());
  if (sort === "value") {
    return products.sort((a, b) => b.cents - a.cents || b.quantity - a.quantity).slice(0, 5);
  }
  const byUnit = new Map<string, BestSeller[]>();
  for (const product of products) {
    const group = byUnit.get(product.unit) || [];
    group.push(product);
    byUnit.set(product.unit, group);
  }
  return Array.from(byUnit.entries())
    .sort(([unitA], [unitB]) => unitA.localeCompare(unitB))
    .flatMap(([, group]) =>
      group.sort((a, b) => b.quantity - a.quantity || b.cents - a.cents).slice(0, 5),
    );
};

export const periodComparisonPercent = (current: number, previous: number): number | null =>
  previous > 0 && Number.isFinite(current) && Number.isFinite(previous)
    ? Math.round(((current - previous) / previous) * 100)
    : null;

export const soldQuantityByListing = (orders: AnalyticsOrder[]): Map<number, number> => {
  const totals = new Map<number, number>();
  for (const order of orders) {
    if (order.fulfillment_status !== "completed" || !order.completed_at || !Number.isFinite(new Date(order.completed_at).getTime())) continue;
    for (const item of order.fulfillment_order_items || []) {
      totals.set(Number(item.listing_id), (totals.get(Number(item.listing_id)) || 0) + Number(item.quantity || 0));
    }
  }
  return totals;
};
