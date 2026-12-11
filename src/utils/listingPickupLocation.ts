import { isValidCoordinatePair } from "./userLocation.ts";

export type ListingLocationPrecision = "confirmed_pin" | "barangay" | "locality";

export interface ListingPublicLocality {
  listing_id: number;
  pickup_locality: string;
  pickup_locality_type: "city" | "municipality";
  pickup_province: string;
  pickup_barangay?: string | null;
  pickup_purok_sitio?: string | null;
  pickup_street?: string | null;
  pickup_place_name?: string | null;
  pickup_landmark?: string | null;
  pickup_instructions?: string | null;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  location_precision?: ListingLocationPrecision | null;
  publicly_confirmed: boolean;
}

export type ListingPickupDraft = Omit<ListingPublicLocality, "listing_id">;

const cleanOptionalText = (value: unknown, maxLen: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
};

export const normalizePrecision = (
  value: unknown,
  hasCoords: boolean,
  hasBarangay: boolean,
): ListingLocationPrecision => {
  if (value === "confirmed_pin" && hasCoords) return "confirmed_pin";
  if (value === "barangay" || hasBarangay) return "barangay";
  return "locality";
};

export const sanitizeListingPickupInput = (
  raw: Partial<ListingPickupDraft> & {
    pickup_locality?: string | null;
    pickup_province?: string | null;
    pickup_locality_type?: "city" | "municipality";
  },
): ListingPickupDraft | null => {
  const locality = cleanOptionalText(raw.pickup_locality, 120);
  const province = cleanOptionalText(raw.pickup_province, 120);
  if (!locality || !province) return null;

  const localityType: "city" | "municipality" =
    raw.pickup_locality_type === "municipality" ? "municipality" : "city";
  const barangay = cleanOptionalText(raw.pickup_barangay, 120);
  const purokSitio = cleanOptionalText(raw.pickup_purok_sitio, 120);
  const street = cleanOptionalText(raw.pickup_street, 160);
  const placeName = cleanOptionalText(raw.pickup_place_name, 160);
  const landmark = cleanOptionalText(raw.pickup_landmark, 180);
  const instructions = cleanOptionalText(raw.pickup_instructions, 400);

  const validCoords = isValidCoordinatePair(raw.pickup_latitude, raw.pickup_longitude);
  const latitude = validCoords ? Math.round(Number(raw.pickup_latitude) * 1e6) / 1e6 : null;
  const longitude = validCoords ? Math.round(Number(raw.pickup_longitude) * 1e6) / 1e6 : null;

  return {
    pickup_locality: locality,
    pickup_locality_type: localityType,
    pickup_province: province,
    pickup_barangay: barangay,
    pickup_purok_sitio: purokSitio,
    pickup_street: street,
    pickup_place_name: placeName,
    pickup_landmark: landmark,
    pickup_instructions: instructions,
    pickup_latitude: latitude,
    pickup_longitude: longitude,
    location_precision: normalizePrecision(raw.location_precision, validCoords, Boolean(barangay)),
    publicly_confirmed: Boolean(raw.publicly_confirmed),
  };
};

/**
 * Concise label for product cards and compact map tooltips.
 * Shows Barangay + City when available, otherwise City + Province.
 */
export const formatConcisePickupLocality = (
  entry: Pick<
    ListingPublicLocality,
    "pickup_barangay" | "pickup_locality" | "pickup_province"
  > | null | undefined,
): string | null => {
  if (!entry || !entry.pickup_locality?.trim()) return null;
  const parts = [
    entry.pickup_barangay?.trim() ? `Brgy. ${entry.pickup_barangay.trim().replace(/^brgy\.?\s+/i, "")}` : null,
    entry.pickup_locality.trim(),
    !entry.pickup_barangay?.trim() ? entry.pickup_province?.trim() : null,
  ].filter(Boolean);
  return parts.join(", ");
};

/**
 * Full human-readable public pickup address for Product Details (never exposes raw lat/lng).
 */
export const formatDetailedPickupAddress = (
  entry: Pick<
    ListingPublicLocality,
    | "pickup_place_name"
    | "pickup_purok_sitio"
    | "pickup_street"
    | "pickup_barangay"
    | "pickup_locality"
    | "pickup_province"
  > | null | undefined,
): string => {
  if (!entry) return "";
  const barangayText = entry.pickup_barangay?.trim()
    ? `Brgy. ${entry.pickup_barangay.trim().replace(/^brgy\.?\s+/i, "")}`
    : null;
  const parts = [
    entry.pickup_purok_sitio?.trim() || null,
    entry.pickup_street?.trim() || null,
    barangayText,
    entry.pickup_locality?.trim() || null,
    entry.pickup_province?.trim() || null,
  ].filter(Boolean);
  return parts.join(", ");
};

export const hasDetailedPickupInfo = (
  entry: ListingPublicLocality | null | undefined,
): boolean =>
  Boolean(
    entry &&
      (entry.pickup_barangay?.trim() ||
        entry.pickup_purok_sitio?.trim() ||
        entry.pickup_street?.trim() ||
        entry.pickup_place_name?.trim() ||
        entry.pickup_landmark?.trim() ||
        entry.pickup_instructions?.trim()),
  );
