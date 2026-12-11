import { enMessages, type TranslationKey } from "./locales/en.ts";
import { filMessages } from "./locales/fil.ts";
import { cebMessages } from "./locales/ceb.ts";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  isSupportedLocale,
  type AppLocale,
  type LocaleOption,
} from "./types.ts";

export {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  isSupportedLocale,
  enMessages,
  filMessages,
  cebMessages,
};
export type { AppLocale, LocaleOption, TranslationKey };

export const LOCALE_DICTIONARIES: Record<AppLocale, Record<TranslationKey, string>> = {
  en: enMessages,
  fil: filMessages,
  ceb: cebMessages,
};

export const getLocaleOption = (locale: AppLocale): LocaleOption =>
  SUPPORTED_LOCALES.find((opt) => opt.code === locale) ?? SUPPORTED_LOCALES[0];

/**
 * Pure translation helper safe for both Vue components and Node unit tests.
 * Never returns raw dotted keys when an English fallback exists.
 */
export const translate = (
  locale: AppLocale,
  key: TranslationKey,
  params?: Record<string, string | number | null | undefined>,
): string => {
  const dict = LOCALE_DICTIONARIES[locale] ?? enMessages;
  let template = dict[key] ?? enMessages[key] ?? "";
  if (!params) return template;
  for (const [paramKey, rawVal] of Object.entries(params)) {
    const replacement = rawVal === null || rawVal === undefined ? "" : String(rawVal);
    template = template.split(`{${paramKey}}`).join(replacement);
  }
  return template;
};

/**
 * Translates a canonical order status into the active display language
 * without mutating the canonical database status string.
 */
export const translateOrderStatus = (
  locale: AppLocale,
  canonicalStatus: string | null | undefined,
): string => {
  const normalized = String(canonicalStatus || "").trim().toLowerCase();
  const key = `orders.status.${normalized}` as TranslationKey;
  if (key in enMessages) {
    return translate(locale, key);
  }
  return canonicalStatus ? String(canonicalStatus).replace(/_/g, " ") : translate(locale, "common.notAvailable");
};

export const translateFulfillmentMethod = (
  locale: AppLocale,
  canonicalMethod: string | null | undefined,
): string => {
  const normalized = String(canonicalMethod || "").trim().toLowerCase();
  const key = `orders.method.${normalized}` as TranslationKey;
  if (key in enMessages) {
    return translate(locale, key);
  }
  return canonicalMethod ? String(canonicalMethod).replace(/_/g, " ") : translate(locale, "common.notAvailable");
};

export const formatLocalizedDistance = (
  locale: AppLocale,
  distanceKm: number | null | undefined,
): string | null => {
  if (typeof distanceKm !== "number" || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return null;
  }
  if (distanceKm < 0.2) {
    return translate(locale, "marketplace.lessThanDistance");
  }
  const value = distanceKm >= 100 ? String(Math.round(distanceKm)) : distanceKm.toFixed(1);
  return translate(locale, "marketplace.approxDistance", { km: value });
};

export const formatLocalizedRatingSummary = (
  locale: AppLocale,
  averageRating: number | null | undefined,
  ratingCount: number | null | undefined,
): string => {
  const count = typeof ratingCount === "number" && Number.isFinite(ratingCount) ? Math.max(0, Math.floor(ratingCount)) : 0;
  if (count === 0 || typeof averageRating !== "number" || !Number.isFinite(averageRating) || averageRating <= 0) {
    return translate(locale, "ratings.noRatingsYet");
  }
  const avg = averageRating.toFixed(1);
  const countText =
    count === 1
      ? translate(locale, "ratings.ratingCount", { count })
      : translate(locale, "ratings.ratingsCount", { count });
  return `${avg} ★ (${countText})`;
};
