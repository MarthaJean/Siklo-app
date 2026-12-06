import { supabase } from "@/lib/supabase";
import type { RoutePreview, RouteResolution } from "@/services/deliveryService";
import { haversineDistanceKm, type GeoPoint } from "@/utils/proximity";
import { isValidCoordinatePair } from "@/utils/userLocation";

export type ProductRouteResult =
  | {
      status: "routed";
      distanceKm: number;
      durationMinutes: number;
      geometry: GeoJSON.Geometry;
      originLabel: string;
      originLatitude: number;
      originLongitude: number;
      profile: "driving-car";
      straightLineKm: number | null;
    }
  | {
      status: "fallback";
      straightLineKm: number | null;
      reason: string;
    };

type CacheEntry = {
  result: ProductRouteResult;
  expiresAt: number;
};

const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;

const routeCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<ProductRouteResult>>();

const normalizeLabel = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const buildCacheKey = (
  buyerPoint: GeoPoint,
  sellerId: string,
  listingId: number | null,
  expectedOriginLabel: string,
) =>
  [
    buyerPoint.latitude.toFixed(4),
    buyerPoint.longitude.toFixed(4),
    sellerId,
    listingId ?? "none",
    normalizeLabel(expectedOriginLabel),
  ].join("|");

const setCachedResult = (key: string, result: ProductRouteResult) => {
  if (routeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey) routeCache.delete(oldestKey);
  }
  routeCache.set(key, {
    result,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
};

export const clearProductRouteCache = () => {
  routeCache.clear();
  inFlightRequests.clear();
};

/**
 * Requests a product-specific privacy-safe road route preview using the
 * existing authorized `resolve-delivery-routes` Edge Function (OpenRouteService).
 * Includes caching, request deduplication, and explicit geographical fallback
 * when road routing is unavailable — never fabricates a route or duration.
 */
export const fetchProductRoutePreview = async (params: {
  buyerPoint: GeoPoint;
  originPoint: GeoPoint;
  originLabel: string;
  sellerId?: string | null;
  listingId?: number | null;
}): Promise<ProductRouteResult> => {
  const { buyerPoint, originPoint, originLabel, sellerId, listingId = null } =
    params;

  const straightLineKm = haversineDistanceKm(buyerPoint, originPoint);

  if (
    !isValidCoordinatePair(buyerPoint.latitude, buyerPoint.longitude) ||
    !isValidCoordinatePair(originPoint.latitude, originPoint.longitude)
  ) {
    return {
      status: "fallback",
      straightLineKm: null,
      reason: "Valid location coordinates are required to preview a route.",
    };
  }

  if (!sellerId || !/^[0-9a-f-]{36}$/i.test(sellerId)) {
    return {
      status: "fallback",
      straightLineKm,
      reason:
        "Road route preview is unavailable for this listing; showing approximate straight-line distance.",
    };
  }

  const cacheKey = buildCacheKey(buyerPoint, sellerId, listingId, originLabel);
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const existingRequest = inFlightRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const requestPromise = (async (): Promise<ProductRouteResult> => {
    try {
      const { data, error } = await supabase.functions.invoke(
        "resolve-delivery-routes",
        {
          body: {
            destination: {
              latitude: Number(buyerPoint.latitude.toFixed(6)),
              longitude: Number(buyerPoint.longitude.toFixed(6)),
            },
            sellerIds: [sellerId],
            ...(listingId ? { listingId } : {}),
          },
        },
      );

      if (error || !data) {
        return {
          status: "fallback",
          straightLineKm,
          reason:
            "Road routing is currently unavailable; showing approximate geographical distance.",
        };
      }

      const resolution = data as RouteResolution;
      const previews: RoutePreview[] = Array.isArray(resolution.previews)
        ? resolution.previews
        : [];

      const expectedNormalized = normalizeLabel(originLabel);
      const matchingPreview =
        previews.find(
          (preview) =>
            preview.seller_id === sellerId &&
            (!expectedNormalized ||
              normalizeLabel(preview.origin_label) === expectedNormalized),
        ) ?? null;

      if (
        !matchingPreview ||
        !matchingPreview.geometry ||
        typeof matchingPreview.distance_km !== "number" ||
        !Number.isFinite(matchingPreview.distance_km) ||
        typeof matchingPreview.duration_minutes !== "number" ||
        !Number.isFinite(matchingPreview.duration_minutes)
      ) {
        return {
          status: "fallback",
          straightLineKm,
          reason:
            "A road route preview for this pickup area is unavailable; showing approximate geographical distance.",
        };
      }

      const routedResult: ProductRouteResult = {
        status: "routed",
        distanceKm: matchingPreview.distance_km,
        durationMinutes: matchingPreview.duration_minutes,
        geometry: matchingPreview.geometry,
        originLabel: matchingPreview.origin_label,
        originLatitude: matchingPreview.origin_latitude,
        originLongitude: matchingPreview.origin_longitude,
        profile: "driving-car",
        straightLineKm,
      };
      setCachedResult(cacheKey, routedResult);
      return routedResult;
    } catch {
      return {
        status: "fallback",
        straightLineKm,
        reason:
          "Road routing could not be reached; showing approximate geographical distance.",
      };
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, requestPromise);
  return requestPromise;
};
