import { supabase } from "@/lib/supabase";
import { isInPhilippines } from "@/utils/philippineBounds";
import type { FulfillmentOrder } from "@/services/ordersService";

export type DeliveryDestination = {
  locality: string;
  province: string;
  latitude?: number | null;
  longitude?: number | null;
  barangay?: string | null;
  landmark?: string | null;
  instructions?: string | null;
};
export type CheckoutItem = { listing_id: number; quantity: number };
export type DeliveryOption = {
  method: "seller_delivery" | "third_party_simulation" | "buyer_pickup";
  service?: string;
  label: string;
  fee: number;
  distance_km?: number | null;
  estimated_duration_minutes?: number | null;
  status: "available";
  simulation?: boolean;
  courier_status?: "unbooked" | "not_applicable";
  vehicle_type?: string;
  capacity_kg?: number;
};
export type DeliverySellerGroup = { seller_id: string; goods_subtotal: number; items: Array<CheckoutItem & { unit_price: number }>; distance_available: boolean; distance_km?: number | null; options: DeliveryOption[] };
export type DeliveryQuote = { seller_groups: DeliverySellerGroup[]; routing_status: "available" | "unavailable" | "coordinates_required" };
export type DeliverySelection = { seller_id: string; method: DeliveryOption["method"]; service?: string };

export type RoutePreview = {
  seller_id: string;
  origin_label: string;
  origin_latitude: number;
  origin_longitude: number;
  distance_km: number;
  duration_minutes: number;
  /** GeoJSON geometry (LineString) of the privacy-safe public-locality preview route. */
  geometry: GeoJSON.Geometry;
};

export type RouteResolution = {
  routes: Array<{ seller_id: string; road_distance_km: number; road_duration_minutes: number | null }>;
  previews: RoutePreview[];
};

export type GeocodedPoint = { latitude: number; longitude: number; locality: string; province: string; barangay?: string; displayName: string };

const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
};

export const getDeliveryQuote = (destination: DeliveryDestination, items: CheckoutItem[]) =>
  rpc<DeliveryQuote>("get_delivery_quote", { p_destination: destination, p_items: items });

/** Resolves trusted road distances/durations and privacy-safe preview routes server-side. */
export const resolveRoutes = async (destination: { latitude: number; longitude: number }, sellerIds: string[]) => {
  const { data, error } = await supabase.functions.invoke("resolve-delivery-routes", {
    body: { destination, sellerIds },
  });
  if (error) throw error;
  return data as RouteResolution;
};

export type ReverseGeocodeResult = { locality: string; province: string; barangay?: string; displayName: string };

export const reverseGeocode = async (latitude: number, longitude: number) => {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("The selected location is invalid.");
  }
  const { data, error } = await supabase.functions.invoke("reverse-geocode", { body: { latitude, longitude } });
  if (error) throw error;
  return data as ReverseGeocodeResult;
};

/** Resolves a routable point for a manually entered Philippine address. */
export const geocodeAddress = async (query: string) => {
  const { data, error } = await supabase.functions.invoke("geocode-address", { body: { query } });
  if (error) throw error;
  const point = data as GeocodedPoint;
  // The lookup searches worldwide, so free text such as a landmark can match abroad.
  if (!isInPhilippines(point?.latitude, point?.longitude)) {
    throw new Error("No matching address was found in the Philippines.");
  }
  return point;
};

export const confirmDeliveryCheckout = (
  destination: DeliveryDestination,
  items: CheckoutItem[],
  selections: DeliverySelection[],
  requestId: string,
  paymentReference: string,
) =>
  rpc<FulfillmentOrder[]>("confirm_delivery_checkout", {
    p_destination: destination,
    p_items: items,
    p_selections: selections,
    p_request_id: requestId,
    p_payment_reference: paymentReference,
  });

// Test-only adapter seam: production callers must use getDeliveryQuote above.
export interface DistanceAdapter { quote(destination: DeliveryDestination, items: CheckoutItem[]): Promise<DeliveryQuote> }
