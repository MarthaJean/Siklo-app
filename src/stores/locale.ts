import { computed, ref } from "vue";
import { defineStore } from "pinia";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  getLocaleOption,
  isSupportedLocale,
  translate,
  translateOrderStatus,
  translateFulfillmentMethod,
  formatLocalizedDistance,
  formatLocalizedRatingSummary,
  type AppLocale,
  type TranslationKey,
} from "@/i18n";
import { translatePhrase } from "@/i18n/phrases/index";
import { supabase } from "@/lib/supabase";

export type { AppLocale, TranslationKey };

export const LOCALE_STORAGE_KEY = "siklo_locale";

const readStoredLocale = (): AppLocale => {
  if (typeof window === "undefined") return DEFAULT_LOCALE;
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return isSupportedLocale(raw) ? raw : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
};

const syncHtmlLang = (locale: AppLocale) => {
  if (typeof document === "undefined") return;
  document.documentElement.lang = getLocaleOption(locale).htmlLang;
};

export const useLocaleStore = defineStore("locale", () => {
  const locale = ref<AppLocale>(readStoredLocale());
  syncHtmlLang(locale.value);

  const currentOption = computed(() => getLocaleOption(locale.value));

  const setLocale = (next: AppLocale, options?: { syncAccount?: boolean }) => {
    if (!isSupportedLocale(next)) return;
    locale.value = next;
    syncHtmlLang(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // Ignore storage quota / privacy mode errors
      }
    }

    // Best-effort persistence into signed-in user metadata (no DB migration required)
    if (options?.syncAccount !== false) {
      void (async () => {
        try {
          const { data } = await supabase.auth.getSession();
          if (data?.session?.user) {
            await supabase.auth.updateUser({ data: { preferred_locale: next } });
          }
        } catch {
          // Local storage remains authoritative if offline or unauthenticated
        }
      })();
    }
  };

  /**
   * Hydrates language from authenticated account metadata ONLY if the user
   * has not explicitly set a browser preference yet.
   */
  const hydrateFromUserMetadata = (metadata: Record<string, unknown> | null | undefined) => {
    const accountLocale = metadata?.preferred_locale;
    if (!isSupportedLocale(accountLocale)) return;
    const hasLocalOverride =
      typeof window !== "undefined" &&
      isSupportedLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
    if (!hasLocalOverride) {
      setLocale(accountLocale, { syncAccount: false });
    }
  };

  const t = (
    key: TranslationKey,
    params?: Record<string, string | number | null | undefined>,
  ): string => translate(locale.value, key, params);

  return {
    locale,
    currentOption,
    supportedLocales: SUPPORTED_LOCALES,
    setLocale,
    hydrateFromUserMetadata,
    t,
  };
});

/** Reactive phrase translation keyed by English text; usable in templates and scripts. */
export const tx = (
  english: string | null | undefined,
  params?: Record<string, string | number | null | undefined>,
): string => translatePhrase(useLocaleStore().locale, english, params);

export const useI18n = () => {
  const store = useLocaleStore();

  const t = (
    key: TranslationKey,
    params?: Record<string, string | number | null | undefined>,
  ): string => translate(store.locale, key, params);

  const orderStatusText = (status: string | null | undefined) =>
    translateOrderStatus(store.locale, status);

  const fulfillmentMethodText = (method: string | null | undefined) =>
    translateFulfillmentMethod(store.locale, method);

  const distanceText = (km: number | null | undefined) =>
    formatLocalizedDistance(store.locale, km);

  const ratingSummaryText = (avg: number | null | undefined, count: number | null | undefined) =>
    formatLocalizedRatingSummary(store.locale, avg, count);

  const formatDate = (value: string | number | Date) => {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(store.currentOption.intlLocale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  return {
    locale: computed(() => store.locale),
    currentOption: computed(() => store.currentOption),
    supportedLocales: SUPPORTED_LOCALES,
    setLocale: store.setLocale,
    t,
    orderStatusText,
    fulfillmentMethodText,
    distanceText,
    ratingSummaryText,
    formatDate,
  };
};

/** "49 pieces" with the unit word translated; the stored unit value is unchanged. */
export const txQuantity = (quantity: number, unit: string | null | undefined): string => {
  const base = unit || "unit";
  return `${quantity} ${tx(quantity === 1 ? base : `${base}s`)}`;
};
