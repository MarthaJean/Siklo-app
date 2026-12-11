import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type RouteRequest = {
  destination: { latitude: number; longitude: number };
  sellerIds: string[];
  listingId?: number;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

// Verified public pickup localities. This is the same curated reference data
// the marketplace client uses; coordinates are approximate public centers,
// never private dispatch points.
const MARKETPLACE_LOCALITIES: Array<{ locality: string; province: string; coordinates: [number, number] }> = [
  { locality: "Butuan City", province: "Agusan del Norte", coordinates: [8.95, 125.54] },
  { locality: "Cabadbaran City", province: "Agusan del Norte", coordinates: [9.12, 125.54] },
  { locality: "Bayugan City", province: "Agusan del Sur", coordinates: [8.76, 125.77] },
];

const maxSellersPerRequest = 12;
const cacheHours = 24;
const isCoordinate = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(city|municipality)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const localityCoordinates = (locality: string, province: string) => {
  const entry = MARKETPLACE_LOCALITIES.find(
    (candidate) =>
      normalize(candidate.locality) === normalize(locality) &&
      normalize(candidate.province) === normalize(province),
  );
  return entry ? { latitude: entry.coordinates[0], longitude: entry.coordinates[1] } : null;
};

type RoadRoute = {
  distanceKm: number;
  durationMinutes: number;
  /** GeoJSON geometry of the road route (LineString). */
  geometry: unknown;
};

const directions = async (
  orsKey: string,
  origin: { latitude: number; longitude: number },
  destination: { latitude: number; longitude: number },
): Promise<RoadRoute | null> => {
  // api.openrouteservice.org was retired on 2026-11-24; routing now lives at
  // api.heigit.org/openrouteservice/v2 (same key and request contract).
  const response = await fetch("https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson", {
    method: "POST",
    headers: { Authorization: orsKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      coordinates: [[origin.longitude, origin.latitude], [destination.longitude, destination.latitude]],
      maneuvers: false,
      instructions: false,
      elevation: false,
    }),
  });
  if (!response.ok) return null;
  const payload = await response.json();
  // The GeoJSON flavor returns a FeatureCollection: features[].properties.summary
  // and features[].geometry (LineString). The /json flavor uses routes[].summary.
  const feature = payload?.features?.[0] ?? payload?.routes?.[0];
  const summary = feature?.properties?.summary ?? feature?.summary;
  const geometry = feature?.geometry;
  if (typeof summary?.distance !== "number" || typeof summary?.duration !== "number" || !geometry) return null;
  if (summary.distance < 0 || summary.duration < 0) return null;
  return {
    distanceKm: Math.round((summary.distance / 1000) * 1000) / 1000,
    durationMinutes: Math.round(summary.duration / 60),
    geometry,
  };
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const orsKey = Deno.env.get("OPENROUTESERVICE_API_KEY");
  if (!supabaseUrl || !serviceRoleKey || !orsKey) {
    return json({ error: "Routing is not configured." }, 503);
  }

  const bearer = request.headers.get("Authorization");
  if (!bearer?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const userClient = createClient(supabaseUrl, serviceRoleKey, { global: { headers: { Authorization: bearer } } });
  const token = bearer.slice(7);
  const { data: auth, error: authError } = await userClient.auth.getUser(token);
  // app_metadata.role may be stored as a number (3) or a string ("3").
  if (authError || !auth.user || String(auth.user.app_metadata?.role ?? "") !== "3") {
    return json({ error: "Buyer authentication is required." }, 403);
  }

  let body: RouteRequest;
  try { body = await request.json() as RouteRequest; } catch { return json({ error: "Invalid request." }, { status: 400 }); }
  if (!isCoordinate(body.destination?.latitude, -90, 90) || !isCoordinate(body.destination?.longitude, -180, 180) || !Array.isArray(body.sellerIds) || body.sellerIds.length === 0 || body.sellerIds.length > maxSellersPerRequest || new Set(body.sellerIds).size !== body.sellerIds.length || body.sellerIds.some((id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))) {
    return json({ error: "Invalid route request." }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);
  // Only resolve sellers represented by active listings, preventing arbitrary route probing.
  const { data: listings, error: listingsError } = await admin.from("listings").select("id, seller_id").in("seller_id", body.sellerIds).eq("status", "active");
  if (listingsError) return json({ error: "Unable to validate sellers." }, { status: 500 });
  const eligibleIds = [...new Set((listings ?? []).map((listing) => listing.seller_id).filter(Boolean))];
  if (eligibleIds.length !== body.sellerIds.length) return json({ error: "One or more sellers are unavailable." }, { status: 400 });

  const { data: cached, error: cacheError } = await admin.from("delivery_route_distances").select("dispatch_seller_id, road_distance_km, road_duration_seconds").in("dispatch_seller_id", eligibleIds).eq("destination_latitude", body.destination.latitude).eq("destination_longitude", body.destination.longitude).or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  if (cacheError) return json({ error: "Unable to read routing cache." }, { status: 500 });
  const distances = new Map((cached ?? []).map((row) => [row.dispatch_seller_id, Number(row.road_distance_km)]));
  const durationSeconds = new Map((cached ?? []).map((row) => [row.dispatch_seller_id, row.road_duration_seconds == null ? null : Number(row.road_duration_seconds)]));
  const missingIds = eligibleIds.filter((id) => !distances.has(id));

  if (missingIds.length) {
    const { data: origins, error: originError } = await admin.from("seller_dispatch_locations").select("seller_id, latitude, longitude").in("seller_id", missingIds);
    if (originError) return json({ error: "Unable to resolve dispatch locations." }, { status: 500 });
    const bySeller = new Map((origins ?? []).map((origin) => [origin.seller_id, origin]));
    for (const sellerId of missingIds) {
      const origin = bySeller.get(sellerId);
      if (!origin) continue; // Deliberately unavailable; private origin is never disclosed.
      const route = await directions(orsKey, { latitude: origin.latitude, longitude: origin.longitude }, body.destination);
      if (!route) continue; // No fallbacks or fabricated distances.
      const expiresAt = new Date(Date.now() + cacheHours * 60 * 60 * 1000).toISOString();
      const { error: writeError } = await admin.from("delivery_route_distances").upsert({ dispatch_seller_id: sellerId, destination_latitude: body.destination.latitude, destination_longitude: body.destination.longitude, road_distance_km: route.distanceKm, road_duration_seconds: Math.round(route.durationMinutes * 600) / 10, provider: "openrouteservice", routed_at: new Date().toISOString(), expires_at: expiresAt }, { onConflict: "dispatch_seller_id,destination_latitude,destination_longitude" });
      if (!writeError) {
        distances.set(sellerId, route.distanceKm);
        durationSeconds.set(sellerId, Math.round(route.durationMinutes * 600) / 10);
      }
    }
  }

  // Privacy-safe map previews: routes start from each seller's PUBLIC pickup
  // locality (approximate center), never from the private dispatch origin.
  const listingIds = (listings ?? []).map((listing) => listing.id);
  const sellerByListing = new Map((listings ?? []).map((listing) => [listing.id, listing.seller_id]));
  const previews: Array<{
    seller_id: string;
    origin_label: string;
    origin_latitude: number;
    origin_longitude: number;
    distance_km: number;
    duration_minutes: number;
    geometry: unknown;
  }> = [];
  if (listingIds.length) {
    // Support both legacy locality-only columns and extended detailed public pickup coordinates.
    let localityRows: Array<{
      listing_id: number;
      pickup_locality: string;
      pickup_province: string;
      pickup_barangay?: string | null;
      pickup_latitude?: number | null;
      pickup_longitude?: number | null;
    }> = [];
    const extendedQuery = await admin
      .from("listing_public_localities")
      .select("listing_id, pickup_locality, pickup_province, pickup_barangay, pickup_latitude, pickup_longitude")
      .in("listing_id", listingIds)
      .eq("publicly_confirmed", true);
    if (!extendedQuery.error && extendedQuery.data) {
      localityRows = extendedQuery.data;
    } else {
      const legacyQuery = await admin
        .from("listing_public_localities")
        .select("listing_id, pickup_locality, pickup_province")
        .in("listing_id", listingIds)
        .eq("publicly_confirmed", true);
      localityRows = legacyQuery.data ?? [];
    }

    type ResolvedPublicOrigin = {
      locality: string;
      province: string;
      barangay?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    };
    const localityBySeller = new Map<string, ResolvedPublicOrigin>();
    const requestedListingId = typeof body.listingId === "number" && Number.isInteger(body.listingId) ? body.listingId : null;
    // Prioritize the explicitly requested listing's pickup locality when provided.
    if (requestedListingId !== null) {
      const matchedRow = localityRows.find((row) => row.listing_id === requestedListingId);
      const matchedSeller = matchedRow ? sellerByListing.get(matchedRow.listing_id) : undefined;
      if (matchedRow && matchedSeller) {
        localityBySeller.set(matchedSeller, {
          locality: matchedRow.pickup_locality,
          province: matchedRow.pickup_province,
          barangay: matchedRow.pickup_barangay ?? null,
          latitude: matchedRow.pickup_latitude ?? null,
          longitude: matchedRow.pickup_longitude ?? null,
        });
      }
    }
    for (const row of localityRows) {
      const sellerId = sellerByListing.get(row.listing_id);
      if (sellerId && !localityBySeller.has(sellerId)) {
        localityBySeller.set(sellerId, {
          locality: row.pickup_locality,
          province: row.pickup_province,
          barangay: row.pickup_barangay ?? null,
          latitude: row.pickup_latitude ?? null,
          longitude: row.pickup_longitude ?? null,
        });
      }
    }
    const previewCache = new Map<string, { distanceKm: number; durationMinutes: number; geometry: unknown } | null>();
    for (const sellerId of eligibleIds) {
      const locality = localityBySeller.get(sellerId);
      if (!locality) continue;
      const origin =
        isCoordinate(locality.latitude, -90, 90) && isCoordinate(locality.longitude, -180, 180)
          ? { latitude: locality.latitude, longitude: locality.longitude }
          : localityCoordinates(locality.locality, locality.province);
      if (!origin) continue;
      const cacheKey = `${origin.latitude.toFixed(4)}|${origin.longitude.toFixed(4)}`;
      if (!previewCache.has(cacheKey)) {
        previewCache.set(cacheKey, await directions(orsKey, origin, body.destination));
      }
      const route = previewCache.get(cacheKey);
      if (!route) continue;
      const labelParts = [locality.barangay?.trim(), locality.locality, locality.province].filter(Boolean);
      previews.push({
        seller_id: sellerId,
        origin_label: labelParts.join(", "),
        origin_latitude: origin.latitude,
        origin_longitude: origin.longitude,
        distance_km: route.distanceKm,
        duration_minutes: route.durationMinutes,
        geometry: route.geometry,
      });
    }
  }

  return json({
    routes: eligibleIds.filter((sellerId) => distances.has(sellerId)).map((seller_id) => {
      const seconds = durationSeconds.get(seller_id);
      return {
        seller_id,
        road_distance_km: distances.get(seller_id)!,
        road_duration_minutes: seconds == null ? null : Math.round(seconds / 60),
      };
    }),
    previews,
  });
});
