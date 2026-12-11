import { supabase } from "@/lib/supabase";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_DESCRIPTION_INPUT_LENGTH,
  MAX_IMAGE_BYTES,
  validateAiListingPayload,
  type AiListingSuggestion,
} from "@/services/aiListingCore";

export type AiListingInputMode =
  | "photo_only"
  | "description_only"
  | "photo_and_description";

export interface GenerateListingSuggestionsResult {
  suggestion: AiListingSuggestion;
  inputMode: AiListingInputMode;
}

const MAX_UPLOAD_DIMENSION = 1280;
// The hosted endpoint rejects request bodies over 4.5 MB, so a photo that is small
// in pixels but heavy in bytes must be re-encoded too.
const MAX_ENCODED_IMAGE_LENGTH = 3_000_000;

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read the selected image."));
    };
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });

/**
 * Downscales large images client-side before sending to the AI endpoint
 * so vision inference remains fast and within payload limits without altering
 * the original file selected for listing publication.
 */
const prepareImageForAi = async (file: File): Promise<string> => {
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    throw new Error("Unsupported file format. Upload a PNG, JPG, or WEBP photo.");
  }
  if (file.size <= 0) {
    throw new Error("The selected image file is empty.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Image is too large. Choose a PNG, JPG, or WEBP under 5 MB.");
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return rawDataUrl;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("The selected image could not be decoded."));
      el.src = rawDataUrl;
    });

    const largest = Math.max(img.naturalWidth, img.naturalHeight);
    if (!largest || (largest <= MAX_UPLOAD_DIMENSION && rawDataUrl.length <= MAX_ENCODED_IMAGE_LENGTH)) {
      return rawDataUrl;
    }

    const scale = Math.min(1, MAX_UPLOAD_DIMENSION / largest);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return rawDataUrl;
    // JPEG has no transparency; without a fill, transparent pixels turn black.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.86);
  } catch {
    return rawDataUrl;
  }
};

export const generateListingSuggestions = async (params: {
  imageFile?: File | null;
  description?: string;
  signal?: AbortSignal;
}): Promise<GenerateListingSuggestionsResult> => {
  const description = (params.description ?? "").trim();
  const imageFile = params.imageFile ?? null;

  if (!imageFile && !description) {
    throw new Error(
      "Upload a biowaste photo or enter a short description to generate suggestions.",
    );
  }

  if (description.length > MAX_DESCRIPTION_INPUT_LENGTH) {
    throw new Error(
      `Keep your short description under ${MAX_DESCRIPTION_INPUT_LENGTH} characters.`,
    );
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error("Sign in as a Seller to use AI-assisted listing.");
  }

  const imageDataUrl = imageFile ? await prepareImageForAi(imageFile) : undefined;

  let response: Response;
  try {
    response = await fetch("/api/ai/listing-suggestions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        ...(imageDataUrl ? { imageDataUrl } : {}),
        ...(description ? { description } : {}),
      }),
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("AI suggestion request was cancelled.");
    }
    throw new Error(
      "Could not reach the AI listing assistant. You can continue filling out the listing manually.",
    );
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const serverMessage =
      typeof payload.error === "string" && payload.error.trim()
        ? payload.error.trim()
        : "AI suggestions could not be generated right now. You can continue manually.";
    throw new Error(serverMessage);
  }

  const validated = validateAiListingPayload(payload.suggestion);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const inputMode: AiListingInputMode =
    payload.inputMode === "photo_and_description" ||
    payload.inputMode === "photo_only" ||
    payload.inputMode === "description_only"
      ? payload.inputMode
      : imageDataUrl && description
        ? "photo_and_description"
        : imageDataUrl
          ? "photo_only"
          : "description_only";

  return {
    suggestion: validated.suggestion,
    inputMode,
  };
};
