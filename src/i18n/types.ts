export type AppLocale = "en" | "fil" | "ceb";

export interface LocaleOption {
  code: AppLocale;
  label: string;
  nativeLabel: string;
  shortLabel: string;
  htmlLang: string;
  intlLocale: string;
}

export const DEFAULT_LOCALE: AppLocale = "en";

export const SUPPORTED_LOCALES: readonly LocaleOption[] = [
  {
    code: "en",
    label: "English",
    nativeLabel: "English",
    shortLabel: "EN",
    htmlLang: "en",
    intlLocale: "en-PH",
  },
  {
    code: "fil",
    label: "Tagalog",
    nativeLabel: "Tagalog",
    shortLabel: "TL",
    htmlLang: "tl",
    intlLocale: "fil-PH",
  },
  {
    code: "ceb",
    label: "Bisaya",
    nativeLabel: "Bisaya",
    shortLabel: "CEB",
    htmlLang: "ceb",
    intlLocale: "en-PH",
  },
] as const;

export const isSupportedLocale = (value: unknown): value is AppLocale =>
  value === "en" || value === "fil" || value === "ceb";

export type LocaleDictionary = Record<string, string>;
