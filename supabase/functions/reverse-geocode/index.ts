type RequestBody = { latitude: number; longitude: number };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const validCoordinate = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

const firstString = (...values: unknown[]): string | null => {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body: RequestBody;
  try { body = await request.json() as RequestBody; } catch { return json({ error: "Invalid location request" }, 400); }
  if (!validCoordinate(body.latitude, -90, 90) || !validCoordinate(body.longitude, -180, 180)) return json({ error: "Invalid coordinates" }, 400);

  const apiKey = Deno.env.get("OPENROUTESERVICE_API_KEY");
  if (!apiKey) return json({ error: "Location lookup is not configured" }, 503);

  const { latitude, longitude } = body;
  try {
    // api.openrouteservice.org geocoding was retired on 2026-11-24; the
    // supported Pelias endpoint is api.heigit.org/pelias/v1 with key in header.
    const url = new URL("https://api.heigit.org/pelias/v1/reverse");
    url.searchParams.set("point.lon", String(longitude));
    url.searchParams.set("point.lat", String(latitude));
    url.searchParams.set("size", "1");
    url.searchParams.set("layers", "neighbourhood,locality,localadmin,county,region,macroregion");
    const response = await fetch(url, {
      headers: { Accept: "application/json", Authorization: apiKey },
    });
    if (!response.ok) return json({ error: "Location lookup is unavailable", upstreamStatus: response.status }, 503);
    const payload = (await response.json()) as { features?: Array<{ properties?: Record<string, unknown> }> };
    const properties = payload.features?.[0]?.properties ?? {};
    const locality = firstString(properties.county, properties.localadmin, properties.locality, properties.name);
    const province = firstString(properties.region, properties.macroregion);
    if (!locality || !province) return json({ error: "No city or province could be identified" }, 422);
    const barangay = firstString(properties.neighbourhood);
    const country = firstString(properties.country);
    return json({
      locality,
      province,
      barangay,
      displayName: [barangay, locality, province, country].filter(Boolean).join(", "),
    });
  } catch {
    return json({ error: "Location lookup is unavailable" }, 503);
  }
});
