import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { zustandStorage } from "@/lib/storage";

export type ColorSchemePreference = "system" | "light" | "dark";

type SettingsState = {
  colorScheme: ColorSchemePreference;
  hasOnboarded: boolean;
  setColorScheme: (c: ColorSchemePreference) => void;
  completeOnboarding: () => void;
  reset: () => void;
};

const initial = { colorScheme: "system" as ColorSchemePreference, hasOnboarded: false };

/** Persisted user preferences. MMKV is synchronous, so state is ready on first render. */
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...initial,
      setColorScheme: (colorScheme) => set({ colorScheme }),
      completeOnboarding: () => set({ hasOnboarded: true }),
      reset: () => set(initial),
    }),
    {
      name: "settings",
      version: 1,
      storage: createJSONStorage(() => zustandStorage),
      partialize: ({ colorScheme, hasOnboarded }) => ({ colorScheme, hasOnboarded }),
    },
  ),
);
