import { supabase } from "@/lib/supabase";

export type OrderListing = {
  id: number;
  title: string | null;
  image_url: string | null;
  price: number | null;
  measurement_unit?: string | null;
};

export type OrderItem = {
  listing_id: number;
  quantity: number;
  unit_price: number;
  listings: OrderListing | null;
};

export type OrderQuotationOption = {
  method: "seller_delivery" | "third_party_simulation" | "buyer_pickup";
  label?: string;
  fee: number;
  distance_km?: number | null;
  estimated_duration_minutes?: number | null;
  vehicle_type?: string | null;
  service?: string | null;
  simulation?: boolean;
  courier_status?: string | null;
};

export type OrderSnapshot = {
  quote?: {
    seller_id?: string;
    goods_subtotal?: number;
    distance_km?: number | null;
    items?: Array<{ listing_id: number; quantity: number; unit_price: number }>;
    options?: OrderQuotationOption[];
  };
  selected_option?: OrderQuotationOption;
};

export type FulfillmentOrder = {
  id: string;
  buyer_id: string;
  seller_id: string;
  request_id: string;
  fulfillment_method: OrderQuotationOption["method"];
  fulfillment_status: string;
  courier_status: string | null;
  destination_locality: string | null;
  destination_province: string | null;
  destination_latitude: number | null;
  destination_longitude: number | null;
  road_distance_km: number | string | null;
  goods_subtotal: number | string;
  delivery_fee: number | string;
  total_amount: number | string;
  quotation_snapshot: OrderSnapshot;
  created_at: string;
  is_legacy: boolean;
  buyer_display_name: string | null;
  seller_display_name: string | null;
  destination_barangay: string | null;
  destination_landmark: string | null;
  delivery_instructions: string | null;
  road_duration_minutes: number | null;
  accepted_at: string | null;
  preparing_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  declined_at: string | null;
  cancellation_reason: string | null;
  decline_reason: string | null;
  cod_collected_at: string | null;
  fulfillment_order_items: OrderItem[];
};

export type OrderPerspective = "buyer" | "seller";

const ORDER_SELECT = [
  "id",
  "buyer_id",
  "seller_id",
  "request_id",
  "fulfillment_method",
  "fulfillment_status",
  "courier_status",
  "destination_locality",
  "destination_province",
  "destination_latitude",
  "destination_longitude",
  "road_distance_km",
  "goods_subtotal",
  "delivery_fee",
  "total_amount",
  "quotation_snapshot",
  "created_at",
  "is_legacy",
  "buyer_display_name",
  "seller_display_name",
  "destination_barangay",
  "destination_landmark",
  "delivery_instructions",
  "road_duration_minutes",
  "accepted_at",
  "preparing_at",
  "dispatched_at",
  "delivered_at",
  "completed_at",
  "cancelled_at",
  "declined_at",
  "cancellation_reason",
  "decline_reason",
  "cod_collected_at",
  "fulfillment_order_items(listing_id,quantity,unit_price,listings(id,title,image_url,price,measurement_unit))",
].join(",");

const asOrderRows = (data: unknown): FulfillmentOrder[] =>
  (Array.isArray(data) ? data : data ? [data] : []) as FulfillmentOrder[];

export const normalizeOrderAmount = (value: number | string | null | undefined): number =>
  value === null || value === undefined ? 0 : Number(value);

export const fetchOrdersForParticipant = async (
  perspective: OrderPerspective,
  userId: string,
): Promise<FulfillmentOrder[]> => {
  if (!userId) return [];
  const column = perspective === "buyer" ? "buyer_id" : "seller_id";
  const pageSize = 1000;
  const rows: FulfillmentOrder[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase
      .from("fulfillment_orders")
      .select(ORDER_SELECT)
      .eq(column, userId)
      .order("created_at", { ascending: false })
      .range(start, start + pageSize - 1);
    if (error) throw error;
    const page = asOrderRows(data);
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
};

export const fetchOrdersByIds = async (orderIds: string[]): Promise<FulfillmentOrder[]> => {
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("fulfillment_orders")
    .select(ORDER_SELECT)
    .in("id", ids)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return asOrderRows(data);
};

export const fetchOrdersByRequestId = async (requestId: string): Promise<FulfillmentOrder[]> => {
  if (!requestId) return [];
  const { data, error } = await supabase
    .from("fulfillment_orders")
    .select(ORDER_SELECT)
    .eq("request_id", requestId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return asOrderRows(data);
};

export type PublicPickupLocalities = Record<number, string>;

export const fetchListingPickupLocalities = async (
  listingIds: number[],
): Promise<PublicPickupLocalities> => {
  const ids = [...new Set(listingIds.filter((id) => Number.isInteger(id)))];
  if (!ids.length) return {};
  const { data, error } = await supabase
    .from("listing_public_localities")
    .select("listing_id,pickup_locality,pickup_province")
    .in("listing_id", ids)
    .eq("publicly_confirmed", true);
  if (error) return {};
  return Object.fromEntries(
    (data || []).map((row) => [
      Number(row.listing_id),
      [row.pickup_locality, row.pickup_province].filter(Boolean).join(", "),
    ]),
  );
};

export const orderListingIds = (orders: FulfillmentOrder[]): number[] =>
  orders.flatMap((order) =>
    (order.fulfillment_order_items || []).map((item) => Number(item.listing_id)),
  );

export const selectedOrderOption = (order: FulfillmentOrder): OrderQuotationOption | null =>
  order.quotation_snapshot?.selected_option ?? null;

export const orderReference = (id: string): string => id.slice(0, 8).toUpperCase();

export const fulfillmentMethodLabel = (order: FulfillmentOrder): string => {
  if (order.fulfillment_method === "seller_delivery") return "Seller Delivery";
  if (order.fulfillment_method === "buyer_pickup") return "Buyer Pickup";
  if (order.fulfillment_method === "third_party_simulation") {
    return selectedOrderOption(order)?.service
      ? `Third-party simulation — ${selectedOrderOption(order)?.service}`
      : "Third-party simulation";
  }
  return order.fulfillment_method || "Not specified";
};

export const vehicleLabel = (vehicle?: string | null): string => {
  const labels: Record<string, string> = {
    motorcycle: "Motorcycle",
    car: "Car",
    pickup: "Pickup truck",
    van: "Van",
    truck: "Truck",
    cargo_vehicle: "Cargo vehicle",
    none: "None",
  };
  return vehicle ? labels[vehicle] ?? vehicle : "";
};

export const orderStatusLabel = (status: string): string => {
  const labels: Record<string, string> = {
    pending_coordination: "Pending coordination",
    pending_acceptance: "Pending Seller acceptance",
    accepted: "Accepted",
    preparing: "Preparing order",
    ready_for_pickup: "Ready for pickup",
    in_transit: "Out for delivery",
    awaiting_confirmation: "Awaiting Buyer confirmation",
    completed: "Completed",
    cancelled: "Cancelled",
    declined: "Declined",
  };
  return labels[status] ?? status;
};

export const orderStatusColor = (status: string): string => {
  const colors: Record<string, string> = {
    pending_coordination: "warning",
    pending_acceptance: "warning",
    accepted: "info",
    preparing: "info",
    ready_for_pickup: "info",
    in_transit: "primary",
    awaiting_confirmation: "primary",
    completed: "success",
    cancelled: "error",
    declined: "error",
  };
  return colors[status] ?? "default";
};

export const orderStatusIcon = (status: string): string => {
  const icons: Record<string, string> = {
    pending_coordination: "mdi-clock-outline",
    pending_acceptance: "mdi-clock-outline",
    accepted: "mdi-clipboard-check-outline",
    preparing: "mdi-package-variant-closed",
    ready_for_pickup: "mdi-map-marker-outline",
    in_transit: "mdi-truck-outline",
    awaiting_confirmation: "mdi-hand-back-right-outline",
    completed: "mdi-check-circle-outline",
    cancelled: "mdi-close-circle-outline",
    declined: "mdi-close-circle-outline",
  };
  return icons[status] ?? "mdi-help-circle-outline";
};

export type OrderFilterGroup = "pending" | "active" | "completed" | "closed";

export const orderFilterGroup = (status: string): OrderFilterGroup => {
  if (status === "pending_acceptance" || status === "pending_coordination") return "pending";
  if (status === "completed") return "completed";
  if (status === "cancelled" || status === "declined") return "closed";
  return "active";
};

/** Full persisted destination for new orders; honest partial data for legacy. */
export const orderDestinationLine = (order: FulfillmentOrder): string =>
  [
    order.destination_landmark,
    order.destination_barangay ? `Brgy. ${order.destination_barangay}` : null,
    order.destination_locality,
    order.destination_province,
  ]
    .filter(Boolean)
    .join(", ");

export const orderDurationMinutes = (order: FulfillmentOrder): number | null =>
  order.road_duration_minutes ?? selectedOrderOption(order)?.estimated_duration_minutes ?? null;

export const formatRoadDistance = (value: number | string | null | undefined): string => {
  const distance = normalizeOrderAmount(value);
  return Number.isFinite(distance) && distance > 0 ? `${distance.toFixed(2)} km` : "Not available";
};

export const formatDrivingDuration = (minutes?: number | null): string => {
  if (minutes === null || minutes === undefined || !Number.isFinite(Number(minutes))) return "Not available";
  const value = Math.max(0, Math.round(Number(minutes)));
  return value >= 60 ? `${Math.floor(value / 60)} hr ${value % 60} min` : `${value} min`;
};
