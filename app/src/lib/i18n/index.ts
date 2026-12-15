import { getLocales, useLocales } from "expo-localization";
import { I18n } from "i18n-js";
import { useSettingsStore, type SupportedLocale } from "@/stores/settings";
import { en, type Translations } from "./translations/en";
import { hi } from "./translations/hi";
import { mr } from "./translations/mr";

export type { SupportedLocale };
export type { Translations };

export const supportedLocales: SupportedLocale[] = ["en", "mr", "hi"];

/** Native-script name for each locale, shown as-is in the language picker. */
export const localeLabels: Record<SupportedLocale, string> = {
  en: "English",
  mr: "मराठी",
  hi: "हिन्दी",
};

/** BCP-47 tags for Intl formatting (currency, numbers, dates). */
export const localeTags: Record<SupportedLocale, string> = {
  en: "en-IN",
  mr: "mr-IN",
  hi: "hi-IN",
};

const isSupported = (code: string | null | undefined): code is SupportedLocale =>
  code != null && (supportedLocales as string[]).includes(code);

/** The device's preferred supported locale, else English. Synchronous. */
export function deviceLocale(): SupportedLocale {
  const code = getLocales()[0]?.languageCode;
  return isSupported(code) ? code : "en";
}

/** Effective locale (honours the in-app preference) without subscribing. */
export function getEffectiveLocale(): SupportedLocale {
  const pref = useSettingsStore.getState().locale;
  return pref === "system" ? deviceLocale() : pref;
}

export const i18n = new I18n({ en, mr, hi });
i18n.enableFallback = true;
i18n.defaultLocale = "en";
i18n.locale = deviceLocale();

/** Flattened dot-path keys of the English dictionary, e.g. "account.title". */
export type TranslationKey = {
  [K in keyof Translations & string]: Translations[K] extends string
    ? K
    : `${K}.${TranslationKeyFor<Translations[K]>}`;
}[keyof Translations & string];

type TranslationKeyFor<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${TranslationKeyFor<T[K]>}`;
}[keyof T & string];

export type TranslateOptions = Record<string, string | number>;

/**
 * Translate a key in the current effective locale. Safe to call from
 * non-React code (lib/format.ts, media errors): it re-resolves the locale
 * each call. Components should use useTranslation() so they re-render when
 * the locale changes.
 */
export function translate(key: TranslationKey | string, options?: TranslateOptions): string {
  i18n.locale = getEffectiveLocale();
  const value = i18n.t(key, options);
  return typeof value === "string" ? value : String(value);
}

/**
 * Hook form of translate(). Subscribes to the language preference and to
 * expo-localization's useLocales(), so on Android (where the OS locale can
 * change while the app runs) the component re-renders with fresh strings.
 * Returns the translate function itself; call it as tr("account.title").
 *
 * Note: most screens already use `t` for the app theme (useAppTheme), hence
 * the conventional `tr` destructure name at call sites.
 */
export function useTranslation(): typeof translate {
  useEffectiveLocale();
  return translate;
}

/** Current effective locale, reactive to preference + OS locale changes. */
export function useEffectiveLocale(): SupportedLocale {
  const pref = useSettingsStore((s) => s.locale);
  const device = useLocales()[0]?.languageCode;
  const locale: SupportedLocale = pref === "system" ? (isSupported(device) ? device : "en") : pref;
  // No module-state mutation here: translate() re-resolves the locale on every
  // call (getEffectiveLocale), so i18n.locale never needs syncing during render.
  return locale;
}

export const isDevanagariLocale = (locale: SupportedLocale) => locale === "mr" || locale === "hi";
