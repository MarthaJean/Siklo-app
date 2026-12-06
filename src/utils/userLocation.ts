import type { PsgcBarangay } from "./philippineAddress";

export type LocationPrecision =
  | "gps"
  | "pin"
  | "geocoded"
  | "locality_approximate";

export type LocationMethod = "gps" | "manual";

export interface SavedAccountLocation {
  regionCode: string | null;
  regionName: string;
  provinceCode: string;
  provinceName: string;
  cityCode: string;
  cityName: string;
  cityType?: "city" | "municipality";
  cityIndependent?: boolean;
  barangayCode: string | null;
  barangayName: string;
  addressDetails: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  precision: LocationPrecision;
  method: LocationMethod;
  confirmedAt: string;
}

const VALID_PRECISIONS = new Set<LocationPrecision>([
  "gps",
  "pin",
  "geocoded",
  "locality_approximate",
]);

const VALID_METHODS = new Set<LocationMethod>(["gps", "manual"]);

export const isValidCoordinatePair = (
  latitude: unknown,
  longitude: unknown,
): latitude is number => {
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return false;
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return false;
  }
  // Reject uninitialized Null Island coordinates.
  if (latitude === 0 && longitude === 0) {
    return false;
  }
  return true;
};

const cleanString = (value: unknown, maxLength = 160): string => {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
};

export const formatAccountAddress = (parts: {
  addressDetails?: string | null;
  barangayName?: string | null;
  cityName?: string | null;
  provinceName?: string | null;
  regionName?: string | null;
  includeDetails?: boolean;
  includeRegion?: boolean;
}): string => {
  const segments: string[] = [];
  const details = cleanString(parts.addressDetails, 160);
  const barangay = cleanString(parts.barangayName, 120);
  const city = cleanString(parts.cityName, 120);
  const province = cleanString(parts.provinceName, 120);
  const region = cleanString(parts.regionName, 120);

  if (parts.includeDetails && details) segments.push(details);
  if (barangay) segments.push(barangay);
  if (city) segments.push(city);
  if (province) segments.push(province);
  if (parts.includeRegion && region) segments.push(region);

  return segments.join(", ");
};

export const formatLocationShort = (
  location: Pick<
    SavedAccountLocation,
    "barangayName" | "cityName" | "provinceName"
  > | null | undefined,
): string => {
  if (!location) return "";
  return [location.barangayName, location.cityName, location.provinceName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
};

export const formatLocationCityProvince = (
  location: Pick<SavedAccountLocation, "cityName" | "provinceName"> | null | undefined,
): string => {
  if (!location) return "";
  return [location.cityName, location.provinceName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
};

export const isApproximateLocation = (
  location: Pick<SavedAccountLocation, "precision"> | null | undefined,
): boolean => {
  if (!location) return false;
  return (
    location.precision === "locality_approximate" ||
    location.precision === "geocoded"
  );
};

export const getLocationPrecisionLabel = (
  precision: LocationPrecision,
): string => {
  switch (precision) {
    case "gps":
      return "GPS-verified location";
    case "pin":
      return "Map-confirmed pin";
    case "geocoded":
      return "Approximate address area";
    case "locality_approximate":
      return "Approximate city/municipality area";
  }
};

export const sanitizeAccountLocation = (
  raw: unknown,
): SavedAccountLocation | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const provinceCode = cleanString(record.provinceCode, 32);
  const provinceName = cleanString(record.provinceName, 120);
  const cityCode = cleanString(record.cityCode, 32);
  const cityName = cleanString(record.cityName, 120);
  const barangayCode = cleanString(record.barangayCode, 32) || null;
  const barangayName = cleanString(record.barangayName, 120);
  const regionCode = cleanString(record.regionCode, 32) || null;
  const regionName = cleanString(record.regionName, 120);
  const addressDetails = cleanString(record.addressDetails, 160);

  const latitude = typeof record.latitude === "number" ? record.latitude : Number(record.latitude);
  const longitude = typeof record.longitude === "number" ? record.longitude : Number(record.longitude);

  if (!provinceName || !cityName) {
    return null;
  }
  if (!isValidCoordinatePair(latitude, longitude)) {
    return null;
  }

  const precision: LocationPrecision = VALID_PRECISIONS.has(
    record.precision as LocationPrecision,
  )
    ? (record.precision as LocationPrecision)
    : "locality_approximate";

  const method: LocationMethod = VALID_METHODS.has(
    record.method as LocationMethod,
  )
    ? (record.method as LocationMethod)
    : "manual";

  const cityType =
    record.cityType === "city" || record.cityType === "municipality"
      ? record.cityType
      : undefined;

  const formattedAddress =
    cleanString(record.formattedAddress, 280) ||
    formatAccountAddress({
      addressDetails,
      barangayName,
      cityName,
      provinceName,
      includeDetails: Boolean(addressDetails),
    });

  const confirmedAt =
    cleanString(record.confirmedAt, 40) || new Date().toISOString();

  return {
    regionCode,
    regionName,
    provinceCode,
    provinceName,
    cityCode,
    cityName,
    ...(cityType ? { cityType } : {}),
    cityIndependent: Boolean(record.cityIndependent),
    barangayCode,
    barangayName,
    addressDetails,
    formattedAddress,
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    precision,
    method,
    confirmedAt,
  };
};

export const parseSavedAccountLocation = (
  userMetadata: Record<string, unknown> | null | undefined,
): SavedAccountLocation | null => {
  if (!userMetadata || typeof userMetadata !== "object") return null;
  return sanitizeAccountLocation(userMetadata.location);
};

export const hasValidAccountLocation = (
  userMetadata: Record<string, unknown> | null | undefined,
): boolean => parseSavedAccountLocation(userMetadata) !== null;

const normalizeBarangayName = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(barangay|brgy\.?)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const matchBarangayByName = (
  barangays: PsgcBarangay[],
  candidate: string | null | undefined,
): PsgcBarangay | null => {
  if (!candidate || !barangays.length) return null;
  const needle = normalizeBarangayName(candidate);
  if (!needle) return null;

  return (
    barangays.find((item) => normalizeBarangayName(item.name) === needle) ??
    barangays.find((item) => {
      const normalized = normalizeBarangayName(item.name);
      return normalized.includes(needle) || needle.includes(normalized);
    }) ??
    null
  );
};
