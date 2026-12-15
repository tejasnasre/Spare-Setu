import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { zustandStorage } from "@/lib/storage";

export type ColorSchemePreference = "system" | "light" | "dark";

/** Languages the app ships translations for (see src/lib/i18n). */
export type SupportedLocale = "en" | "mr" | "hi";

/** "system" follows the device locale (expo-localization); else a fixed language. */
export type LocalePreference = "system" | SupportedLocale;

type SettingsState = {
  colorScheme: ColorSchemePreference;
  locale: LocalePreference;
  hasOnboarded: boolean;
  setColorScheme: (c: ColorSchemePreference) => void;
  setLocale: (l: LocalePreference) => void;
  completeOnboarding: () => void;
  reset: () => void;
};

const initial = {
  colorScheme: "system" as ColorSchemePreference,
  locale: "system" as LocalePreference,
  hasOnboarded: false,
};

/** Persisted user preferences. MMKV is synchronous, so state is ready on first render. */
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...initial,
      setColorScheme: (colorScheme) => set({ colorScheme }),
      setLocale: (locale) => set({ locale }),
      completeOnboarding: () => set({ hasOnboarded: true }),
      reset: () => set(initial),
    }),
    {
      name: "settings",
      version: 2,
      storage: createJSONStorage(() => zustandStorage),
      partialize: ({ colorScheme, locale, hasOnboarded }) => ({ colorScheme, locale, hasOnboarded }),
      migrate: (persisted) => {
        const s = (persisted ?? {}) as { colorScheme?: ColorSchemePreference; locale?: LocalePreference; hasOnboarded?: boolean };
        return { colorScheme: s.colorScheme ?? "system", locale: s.locale ?? "system", hasOnboarded: s.hasOnboarded ?? false };
      },
    },
  ),
);
