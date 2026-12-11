import type { ListingType } from "../stores/listingsData";
import type { ListingPublicLocality } from "./listingPickupLocation.ts";
import { formatConcisePickupLocality } from "./listingPickupLocation.ts";
import { getMarketplaceLocality } from "./marketplaceLocalities.ts";
import { matchesMarketplaceQuery } from "../pages/hometab/utils/matchesMarketplaceQuery.ts";
import { isValidCoordinatePair } from "./userLocation.ts";

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export type ListingOrigin = {
  label: string;
  locality: string;
  province: string;
  barangay?: string | null;
  localityType: "city" | "municipality";
  latitude: number;
  longitude: number;
  isApproximateArea: boolean;
};

export type ProximitySortMode =
  | "recommended"
  | "nearest"
  | "farthest"
  | "newest"
  | "price-asc"
  | "price-desc";

export interface DistanceRadiusOption {
  label: string;
  shortLabel: string;
  value: number | null;
}

export const DISTANCE_RADIUS_OPTIONS: DistanceRadiusOption[] = [
  { label: "Any distance", shortLabel: "Any", value: null },
  { label: "Within 5 km", shortLabel: "≤ 5 km", value: 5 },
  { label: "Within 10 km", shortLabel: "≤ 10 km", value: 10 },
  { label: "Within 25 km", shortLabel: "≤ 25 km", value: 25 },
  { label: "Within 50 km", shortLabel: "≤ 50 km", value: 50 },
];

export interface ListingWithProximity {
  listing: ListingType;
  origin: ListingOrigin | null;
  localityLabel: string | null;
  distanceKm: number | null;
}

const EARTH_RADIUS_KM = 6371.0088;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Computes straight-line geographical distance between two WGS-84 points
 * using the Haversine formula. Returns null for invalid coordinates.
 */
export const haversineDistanceKm = (
  from: GeoPoint | null | undefined,
  to: GeoPoint | null | undefined,
): number | null => {
  if (
    !from ||
    !to ||
    !isValidCoordinatePair(from.latitude, from.longitude) ||
    !isValidCoordinatePair(to.latitude, to.longitude)
  ) {
    return null;
  }

  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const a =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  const km = EARTH_RADIUS_KM * c;

  return Number.isFinite(km) ? Math.round(km * 100) / 100 : null;
};

/**
 * Formats an approximate straight-line geographical distance for UI display.
 * Returns null when distance is unavailable — never fabricates "0 km".
 */
export const formatApproximateDistance = (
  distanceKm: number | null | undefined,
): string | null => {
  if (
    typeof distanceKm !== "number" ||
    !Number.isFinite(distanceKm) ||
    distanceKm < 0
  ) {
    return null;
  }
  if (distanceKm < 0.2) {
    return "Less than 0.2 km away (approx.)";
  }
  if (distanceKm >= 100) {
    return `Approximately ${Math.round(distanceKm)} km away`;
  }
  return `Approximately ${distanceKm.toFixed(1)} km away`;
};

export const formatDistanceBadge = (
  distanceKm: number | null | undefined,
): string | null => {
  if (
    typeof distanceKm !== "number" ||
    !Number.isFinite(distanceKm) ||
    distanceKm < 0
  ) {
    return null;
  }
  if (distanceKm < 0.2) {
    return "< 0.2 km";
  }
  if (distanceKm >= 100) {
    return `~${Math.round(distanceKm)} km`;
  }
  return `~${distanceKm.toFixed(1)} km`;
};

export const formatTravelDuration = (
  minutes: number | null | undefined,
): string => {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0) {
    return "";
  }
  const rounded = Math.max(1, Math.round(minutes));
  if (rounded >= 60) {
    const hours = Math.floor(rounded / 60);
    const mins = rounded % 60;
    return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
  }
  return `${rounded} min`;
};

/**
 * Resolves the listing's permitted public pickup origin.
 * Never fabricates coordinates or accesses private residential addresses.
 */
export const resolveListingOrigin = (
  listingId: number,
  localityByListingId: Map<number, ListingPublicLocality>,
): ListingOrigin | null => {
  const locality = localityByListingId.get(listingId);
  if (!locality || !locality.publicly_confirmed) {
    return null;
  }

  const label =
    formatConcisePickupLocality(locality) ||
    `${locality.pickup_locality}, ${locality.pickup_province}`;

  if (isValidCoordinatePair(locality.pickup_latitude, locality.pickup_longitude)) {
    return {
      label,
      locality: locality.pickup_locality,
      province: locality.pickup_province,
      barangay: locality.pickup_barangay ?? null,
      localityType: locality.pickup_locality_type,
      latitude: Number(locality.pickup_latitude),
      longitude: Number(locality.pickup_longitude),
      isApproximateArea: locality.location_precision !== "confirmed_pin",
    };
  }

  const mapped = getMarketplaceLocality(
    locality.pickup_locality,
    locality.pickup_province,
  );
  if (!mapped) {
    return null;
  }

  return {
    label,
    locality: locality.pickup_locality,
    province: locality.pickup_province,
    barangay: locality.pickup_barangay ?? null,
    localityType: locality.pickup_locality_type,
    latitude: mapped.coordinates[0],
    longitude: mapped.coordinates[1],
    isApproximateArea: true,
  };
};

export const getListingLocalityLabel = (
  listingId: number,
  localityByListingId: Map<number, ListingPublicLocality>,
): string | null => {
  const locality = localityByListingId.get(listingId);
  if (!locality || !locality.publicly_confirmed) return null;
  return (
    formatConcisePickupLocality(locality) ||
    `${locality.pickup_locality}, ${locality.pickup_province}`
  );
};

export interface ProximityDiscoveryOptions {
  buyerPoint: GeoPoint | null;
  localityByListingId: Map<number, ListingPublicLocality>;
  sort: ProximitySortMode;
  maxDistanceKm?: number | null;
  query?: string;
  category?: string;
  selectedLocality?: string | null;
  maxPrice?: number | null;
  activeOnly?: boolean;
  eligibleListingIds?: Set<number> | null;
}

const compareNewest = (a: ListingType, b: ListingType): number =>
  new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

/**
 * Filters and sorts marketplace listings using the Buyer's geographical
 * reference point, preserving full compatibility with search, category,
 * locality, and price filters.
 */
export const applyProximityDiscovery = (
  listings: ListingType[],
  options: ProximityDiscoveryOptions,
): ListingWithProximity[] => {
  const {
    buyerPoint,
    localityByListingId,
    sort,
    maxDistanceKm = null,
    query = "",
    category = "all",
    selectedLocality = null,
    maxPrice = null,
    activeOnly = false,
    eligibleListingIds = null,
  } = options;

  const hasBuyerPoint =
    buyerPoint !== null &&
    isValidCoordinatePair(buyerPoint.latitude, buyerPoint.longitude);

  const validMaxPrice =
    maxPrice !== null && Number.isFinite(maxPrice) && maxPrice >= 0
      ? maxPrice
      : null;

  const validRadius =
    hasBuyerPoint &&
    maxDistanceKm !== null &&
    Number.isFinite(maxDistanceKm) &&
    maxDistanceKm > 0
      ? maxDistanceKm
      : null;

  const enriched: ListingWithProximity[] = [];

  for (const listing of listings) {
    if (activeOnly && listing.status?.toLowerCase() !== "active") {
      continue;
    }

    if (
      query.trim() &&
      !matchesMarketplaceQuery(query, [
        listing.title,
        listing.description,
        listing.type,
      ])
    ) {
      continue;
    }

    if (category && category !== "all" && listing.type !== category) {
      continue;
    }

    const localityLabel = getListingLocalityLabel(
      listing.id,
      localityByListingId,
    );

    if (selectedLocality && localityLabel !== selectedLocality) {
      continue;
    }

    if (
      validMaxPrice !== null &&
      (listing.price === null || listing.price > validMaxPrice)
    ) {
      continue;
    }

    const origin = resolveListingOrigin(listing.id, localityByListingId);
    const distanceKm =
      hasBuyerPoint && origin
        ? haversineDistanceKm(buyerPoint, origin)
        : null;

    if (validRadius !== null) {
      if (distanceKm === null || distanceKm > validRadius) {
        continue;
      }
    }

    enriched.push({
      listing,
      origin,
      localityLabel,
      distanceKm,
    });
  }

  enriched.sort((a, b) => {
    if (sort === "price-asc") {
      const diff =
        (a.listing.price ?? Number.POSITIVE_INFINITY) -
        (b.listing.price ?? Number.POSITIVE_INFINITY);
      return diff !== 0 ? diff : compareNewest(a.listing, b.listing);
    }

    if (sort === "price-desc") {
      const diff =
        (b.listing.price ?? Number.NEGATIVE_INFINITY) -
        (a.listing.price ?? Number.NEGATIVE_INFINITY);
      return diff !== 0 ? diff : compareNewest(a.listing, b.listing);
    }

    if (sort === "nearest" || (sort === "recommended" && hasBuyerPoint)) {
      const aHas = a.distanceKm !== null;
      const bHas = b.distanceKm !== null;
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;

      if (aHas && bHas) {
        if (sort === "recommended") {
          // Within the same locality (~0.5 km), gently prioritize purchase-eligible listings,
          // while strictly prioritizing closer Sellers across distinct distances.
          const distDiff = a.distanceKm! - b.distanceKm!;
          if (Math.abs(distDiff) > 0.5) {
            return distDiff;
          }
          if (eligibleListingIds) {
            const aElig = eligibleListingIds.has(a.listing.id) ? 0 : 1;
            const bElig = eligibleListingIds.has(b.listing.id) ? 0 : 1;
            if (aElig !== bElig) return aElig - bElig;
          }
          if (distDiff !== 0) return distDiff;
        } else {
          const distDiff = a.distanceKm! - b.distanceKm!;
          if (distDiff !== 0) return distDiff;
        }
      }

      return compareNewest(a.listing, b.listing);
    }

    if (sort === "farthest" && hasBuyerPoint) {
      const aHas = a.distanceKm !== null;
      const bHas = b.distanceKm !== null;
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;
      if (aHas && bHas) {
        const distDiff = b.distanceKm! - a.distanceKm!;
        if (distDiff !== 0) return distDiff;
      }
      return compareNewest(a.listing, b.listing);
    }

    return compareNewest(a.listing, b.listing);
  });

  return enriched;
};
