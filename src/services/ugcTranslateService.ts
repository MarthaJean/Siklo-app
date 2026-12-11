import { supabase } from "@/lib/supabase";
import type { AppLocale } from "@/i18n";

export type UgcContentType = "product" | "pickup" | "review" | "message";

export interface UgcTranslateResult {
  translatedText: string;
  targetLocale: AppLocale;
  cached: boolean;
}

// Client-side cache for non-private content only (never cache private chat messages).
const clientPublicCache = new Map<string, string>();

export const translateUserContent = async (params: {
  text: string;
  targetLocale: AppLocale;
  contentType: UgcContentType;
  signal?: AbortSignal;
}): Promise<UgcTranslateResult> => {
  const cleanText = params.text.trim();
  if (!cleanText) {
    throw new Error("Nothing to translate.");
  }

  const cacheKey = `${params.targetLocale}:${params.contentType}:${cleanText}`;
  if (params.contentType !== "message" && clientPublicCache.has(cacheKey)) {
    return {
      translatedText: clientPublicCache.get(cacheKey)!,
      targetLocale: params.targetLocale,
      cached: true,
    };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) {
    throw new Error("Sign in to translate user-written content.");
  }

  const response = await fetch("/api/ai/translate", {
    method: "POST",
    signal: params.signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      text: cleanText,
      targetLocale: params.targetLocale,
      contentType: params.contentType,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    translatedText?: string;
    error?: string;
    cached?: boolean;
  };

  if (!response.ok || !payload.translatedText) {
    throw new Error(
      payload.error || "Translation is temporarily unavailable. Showing original text.",
    );
  }

  if (params.contentType !== "message") {
    clientPublicCache.set(cacheKey, payload.translatedText);
  }

  return {
    translatedText: payload.translatedText,
    targetLocale: params.targetLocale,
    cached: Boolean(payload.cached),
  };
};
