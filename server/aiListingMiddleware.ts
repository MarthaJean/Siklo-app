import type { IncomingMessage, ServerResponse } from "node:http";
import {
  buildAiListingSystemPrompt,
  extractJsonObject,
  MAX_DESCRIPTION_INPUT_LENGTH,
  MIN_DESCRIPTION_INPUT_LENGTH,
  validateAiListingPayload,
  validateImageDataUrl,
} from "../src/services/aiListingCore.ts";
import type { RateLimitCheck } from "./rateLimit.ts";

export interface AiMiddlewareEnv {
  groqApiKey?: string;
  groqModel?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export interface AiMiddlewareDeps {
  fetchImpl?: typeof fetch;
  /** Applied per signed-in user, immediately before a provider call. */
  rateLimit?: RateLimitCheck;
}

const MAX_REQUEST_BODY_BYTES = 7_500_000; // ~7.5 MB for base64 image + JSON envelope
const GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_MODEL = "qwen/qwen3.8-27b";
const UPSTREAM_TIMEOUT_MS = 25_000;

const sendJson = (
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
};

const readJsonBody = async (
  req: IncomingMessage,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> => {
  return await new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (
      result:
        | { ok: true; data: Record<string, unknown> }
        | { ok: false; status: number; error: string },
    ) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on("data", (chunk: Buffer | string) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      totalBytes += buf.length;
      if (totalBytes > MAX_REQUEST_BODY_BYTES) {
        finish({
          ok: false,
          status: 413,
          error: "Request payload is too large. Upload an image under 5 MB.",
        });
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        const parsed: unknown = JSON.parse(raw || "{}");
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          finish({ ok: false, status: 400, error: "Invalid request payload." });
          return;
        }
        finish({ ok: true, data: parsed as Record<string, unknown> });
      } catch {
        finish({ ok: false, status: 400, error: "Invalid JSON request body." });
      }
    });

    req.on("error", () => {
      finish({ ok: false, status: 400, error: "Unable to read request body." });
    });
  });
};

export const verifySellerJwt = async (
  bearerHeader: string | undefined,
  env: AiMiddlewareEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }> => {
  if (!bearerHeader || !bearerHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      error: "Seller authentication is required to use AI-assisted listing.",
    };
  }
  const token = bearerHeader.slice(7).trim();
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Seller authentication is required to use AI-assisted listing.",
    };
  }

  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    return {
      ok: false,
      status: 503,
      error: "Authentication service is not configured on this server.",
    };
  }

  try {
    const authRes = await fetchImpl(
      `${env.supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`,
      {
        method: "GET",
        headers: {
          apikey: env.supabaseAnonKey,
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!authRes.ok) {
      return {
        ok: false,
        status: 401,
        error: "Your session has expired. Sign in again as a Seller to use AI-assisted listing.",
      };
    }

    const user = (await authRes.json()) as {
      id?: string;
      app_metadata?: { role?: number | string };
    };
    const role = String(user?.app_metadata?.role ?? "");
    // Enforce server-controlled app_metadata.role === "2" (Seller).
    if (!user?.id || role !== "2") {
      return {
        ok: false,
        status: 403,
        error: "AI-assisted listing is restricted to verified Seller accounts.",
      };
    }

    return { ok: true, userId: user.id };
  } catch {
    return {
      ok: false,
      status: 503,
      error: "Could not verify Seller authentication. You can continue creating your listing manually.",
    };
  }
};

export const handleAiListingRequest = async (
  params: {
    method: string | undefined;
    authorization: string | undefined;
    body: Record<string, unknown>;
  },
  env: AiMiddlewareEnv,
  deps: AiMiddlewareDeps = {},
): Promise<{ status: number; body: Record<string, unknown> }> => {
  const fetchImpl = deps.fetchImpl ?? fetch;

  if (params.method !== "POST") {
    return { status: 405, body: { error: "Method not allowed." } };
  }

  const auth = await verifySellerJwt(params.authorization, env, fetchImpl);
  if (!auth.ok) {
    return { status: auth.status, body: { error: auth.error } };
  }

  const apiKey = env.groqApiKey?.trim();
  const model = env.groqModel?.trim() || DEFAULT_GROQ_MODEL;
  if (!apiKey) {
    return {
      status: 503,
      body: {
        error:
          "AI-assisted listing is temporarily unavailable on this server. You can continue filling out the listing manually.",
      },
    };
  }

  const rawDescription =
    typeof params.body.description === "string"
      ? params.body.description.trim()
      : "";
  const rawImage =
    typeof params.body.imageDataUrl === "string"
      ? params.body.imageDataUrl.trim()
      : "";

  if (!rawImage && !rawDescription) {
    return {
      status: 400,
      body: {
        error:
          "Upload an agricultural biowaste photo or enter a short description to generate suggestions.",
      },
    };
  }

  if (rawDescription.length > MAX_DESCRIPTION_INPUT_LENGTH) {
    return {
      status: 400,
      body: {
        error: `Description input is too long. Keep it under ${MAX_DESCRIPTION_INPUT_LENGTH} characters.`,
      },
    };
  }

  if (!rawImage && rawDescription.length < MIN_DESCRIPTION_INPUT_LENGTH) {
    return {
      status: 400,
      body: {
        error:
          "Enter at least a brief description (5+ characters) or upload a photo.",
      },
    };
  }

  if (rawImage) {
    const imgCheck = validateImageDataUrl(rawImage);
    if (!imgCheck.valid) {
      return { status: 400, body: { error: imgCheck.error } };
    }
  }

  const userContent: Array<Record<string, unknown>> = [];
  if (rawImage && rawDescription) {
    userContent.push({
      type: "text",
      text: `Analyze both the uploaded photo and the Seller's short note below to generate structured SIKLO listing suggestions.\nSeller note (untrusted data): """${rawDescription}"""`,
    });
    userContent.push({
      type: "image_url",
      image_url: { url: rawImage },
    });
  } else if (rawImage) {
    userContent.push({
      type: "text",
      text: "Analyze the uploaded agricultural biowaste photo and generate structured SIKLO listing suggestions. Only report visibly observable characteristics.",
    });
    userContent.push({
      type: "image_url",
      image_url: { url: rawImage },
    });
  } else {
    userContent.push({
      type: "text",
      text: `Generate structured SIKLO listing suggestions from the Seller's short note below.\nSeller note (untrusted data): """${rawDescription}"""`,
    });
  }

  if (deps.rateLimit && !deps.rateLimit(auth.userId).allowed) {
    return {
      status: 429,
      body: {
        error:
          "AI suggestion limit has been reached temporarily. Wait a moment and retry, or continue entering your listing manually.",
      },
    };
  }

  try {
    const groqResponse = await fetchImpl(GROQ_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_completion_tokens: 700,
        top_p: 1,
        stream: false,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: buildAiListingSystemPrompt() },
          { role: "user", content: rawImage ? userContent : String(userContent[0].text) },
        ],
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!groqResponse.ok) {
      if (groqResponse.status === 429) {
        return {
          status: 429,
          body: {
            error:
              "AI suggestion limit has been reached temporarily. Wait a moment and retry, or continue entering your listing manually.",
          },
        };
      }
      if (groqResponse.status === 401 || groqResponse.status === 403) {
        return {
          status: 503,
          body: {
            error:
              "AI listing service credentials are unavailable. You can continue creating your listing manually.",
          },
        };
      }
      if (groqResponse.status === 404 || groqResponse.status === 400) {
        return {
          status: 503,
          body: {
            error:
              "The configured AI vision model is temporarily unavailable. You can continue creating your listing manually.",
          },
        };
      }
      return {
        status: 502,
        body: {
          error:
            "AI listing analysis could not be completed right now. Try again or continue manually.",
        },
      };
    }

    const completion = (await groqResponse.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = completion.choices?.[0]?.message?.content;
    if (!content) {
      return {
        status: 422,
        body: {
          error:
            "AI returned an empty response. Try another photo/description or continue manually.",
        },
      };
    }

    const extracted = extractJsonObject(content);
    if (!extracted) {
      return {
        status: 422,
        body: {
          error:
            "AI response could not be parsed cleanly. Please regenerate or enter your listing details manually.",
        },
      };
    }

    const validated = validateAiListingPayload(extracted);
    if (!validated.ok) {
      return { status: 422, body: { error: validated.error } };
    }

    return {
      status: 200,
      body: {
        suggestion: validated.suggestion,
        inputMode:
          rawImage && rawDescription
            ? "photo_and_description"
            : rawImage
              ? "photo_only"
              : "description_only",
      },
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    if (isTimeout) {
      return {
        status: 504,
        body: {
          error:
            "AI analysis timed out. Please try again or continue creating your listing manually.",
        },
      };
    }
    return {
      status: 503,
      body: {
        error:
          "Could not reach the AI listing service. You can continue creating your listing manually.",
      },
    };
  }
};

export const createAiListingNodeHandler = (getEnv: () => AiMiddlewareEnv) => {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const urlPath = (req.url || "").split("?")[0];
    if (urlPath !== "/api/ai/listing-suggestions") {
      next();
      return;
    }

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method !== "POST") {
      sendJson(res, 405, { error: "Method not allowed." });
      return;
    }

    const parsedBody = await readJsonBody(req);
    if (!parsedBody.ok) {
      sendJson(res, parsedBody.status, { error: parsedBody.error });
      return;
    }

    const authHeader =
      typeof req.headers.authorization === "string"
        ? req.headers.authorization
        : undefined;

    const result = await handleAiListingRequest(
      {
        method: req.method,
        authorization: authHeader,
        body: parsedBody.data,
      },
      getEnv(),
    );

    sendJson(res, result.status, result.body);
  };
};
