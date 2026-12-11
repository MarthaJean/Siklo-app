import type { AppLocale } from "../types.ts";
import type { PhraseTable } from "./types.ts";
import { accountPhrases } from "./account.ts";
import { adminPhrases } from "./admin.ts";
import { buyerPhrases } from "./buyer.ts";
import { messagePhrases } from "./messages.ts";
import { sellerPhrases } from "./seller.ts";

export type { PhraseTable };

export const PHRASES: PhraseTable = {
  ...messagePhrases,
  ...accountPhrases,
  ...adminPhrases,
  ...buyerPhrases,
  ...sellerPhrases,
};

/**
 * Translates a static interface phrase keyed by its English text. Unknown
 * phrases (including user-generated content) are returned unchanged.
 */
export const translatePhrase = (
  locale: AppLocale,
  english: string | null | undefined,
  params?: Record<string, string | number | null | undefined>,
): string => {
  const source = english ?? "";
  let out = source;
  if (locale !== "en" && Object.prototype.hasOwnProperty.call(PHRASES, source)) {
    out = PHRASES[source][locale === "fil" ? 0 : 1];
  }
  if (!params) return out;
  for (const [key, value] of Object.entries(params)) {
    out = out.split(`{${key}}`).join(value === null || value === undefined ? "" : String(value));
  }
  return out;
};
