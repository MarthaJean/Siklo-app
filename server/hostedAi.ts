/**
 * Hosted (Vercel Function) adapters for the two AI endpoints. All behaviour lives
 * in the same handlers the local Vite middleware uses; this file only converts a
 * web Request into their input and enforces hosted limits.
 */
import { handleAiListingRequest, type AiMiddlewareDeps, type AiMiddlewareEnv } from "./aiListingMiddleware.ts";
import { createAiTranslateRequestHandler } from "./aiTranslateMiddleware.ts";
import { createRateLimiter } from "./rateLimit.ts";

/** Vercel Functions reject larger request bodies before the code runs. */
export const MAX_HOSTED_LISTING_BODY_BYTES = 4_500_000;
export const MAX_HOSTED_TRANSLATE_BODY_BYTES = 24_000;

const readHostedEnv = (): AiMiddlewareEnv => ({
  groqApiKey: process.env.GROQ_API_KEY,
  groqModel: process.env.GROQ_MODEL,
  supabaseUrl: process.env.VITE_SUPABASE_URL,
  supabaseAnonKey: process.env.VITE_SUPABASE_ANON_KEY,
});

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

type BodyResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string };

const readBody = async (request: Request, maxBytes: number, tooLarge: string): Promise<BodyResult> => {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) {
    return { ok: false, status: 413, error: tooLarge };
  }
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > maxBytes) {
      return { ok: false, status: 413, error: tooLarge };
    }
    const parsed: unknown = JSON.parse(raw || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: "Invalid request payload." };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON request body." };
  }
};

export const createHostedListingHandler = (
  getEnv: () => AiMiddlewareEnv = readHostedEnv,
  deps: AiMiddlewareDeps = {},
) => {
  const rateLimit = deps.rateLimit ?? createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });

  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return json(405, { error: "Method not allowed." });

    const body = await readBody(
      request,
      MAX_HOSTED_LISTING_BODY_BYTES,
      "Request payload is too large. Upload a smaller photo.",
    );
    if (!body.ok) return json(body.status, { error: body.error });

    const result = await handleAiListingRequest(
      {
        method: request.method,
        authorization: request.headers.get("authorization") ?? undefined,
        body: body.data,
      },
      getEnv(),
      { ...deps, rateLimit },
    );
    return json(result.status, result.body);
  };
};

export const createHostedTranslateHandler = (
  getEnv: () => AiMiddlewareEnv = readHostedEnv,
  deps: AiMiddlewareDeps = {},
) => {
  const rateLimit = deps.rateLimit ?? createRateLimiter({ limit: 30, windowMs: 5 * 60_000 });
  const handle = createAiTranslateRequestHandler({ ...deps, rateLimit });

  return async (request: Request): Promise<Response> => {
    const result = await handle(
      {
        method: request.method,
        authorization: request.headers.get("authorization") ?? undefined,
        readBody: () => readBody(request, MAX_HOSTED_TRANSLATE_BODY_BYTES, "Text is too long to translate."),
      },
      getEnv(),
    );
    return json(result.status, result.body);
  };
};
