type GeocodeRequest = { query: string };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const firstString = (...values: unknown[]): string | null => {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const apiKey = Deno.env.get("OPENROUTESERVICE_API_KEY");
  if (!apiKey) return json({ error: "Location lookup is not configured" }, 503);

  let body: GeocodeRequest;
  try { body = await request.json() as GeocodeRequest; } catch { return json({ error: "Invalid address request" }, 400); }
  if (typeof body.query !== "string" || body.query.trim().length < 3 || body.query.length > 240) {
    return json({ error: "Invalid address query" }, 400);
  }

  try {
    // api.openrouteservice.org geocoding was retired on 2026-11-24; the
    // supported Pelias endpoint is api.heigit.org/pelias/v1 with key in header.
    const url = new URL("https://api.heigit.org/pelias/v1/search");
    url.searchParams.set("text", body.query.trim());
    url.searchParams.set("size", "1");
    url.searchParams.set("layers", "locality,localadmin,county,borough,neighbourhood,address,street,venue");
    const response = await fetch(url, {
      headers: { Accept: "application/json", Authorization: apiKey },
    });
    if (!response.ok) return json({ error: "Address lookup is unavailable", upstreamStatus: response.status }, 503);
    const payload = (await response.json()) as {
      features?: Array<{ properties?: Record<string, unknown>; geometry?: { coordinates?: number[] } }>;
    };
    const feature = payload.features?.[0];
    const coordinates = feature?.geometry?.coordinates;
    if (!coordinates || coordinates.length < 2 || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) {
      return json({ error: "No routable address point could be identified" }, 422);
    }
    const properties = feature?.properties ?? {};
    const locality = firstString(properties.county, properties.localadmin, properties.locality, properties.name);
    const province = firstString(properties.region, properties.macroregion);
    const barangay = firstString(properties.neighbourhood);
    return json({
      latitude: coordinates[1],
      longitude: coordinates[0],
      locality: locality ?? "",
      province: province ?? "",
      barangay: barangay ?? "",
      displayName: firstString(properties.label) ?? body.query.trim(),
    });
  } catch {
    return json({ error: "Address lookup is unavailable" }, 503);
  }
});
