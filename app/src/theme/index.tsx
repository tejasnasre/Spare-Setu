import { createContext, useContext, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider, type Theme as NavTheme } from "expo-router";
import { useSettingsStore } from "@/stores/settings";
import { darkColors, lightColors, type ThemeColors } from "./colors";
import { darkShadows, lightShadows, radius, spacing, typography, type ThemeShadows } from "./tokens";

export type Theme = {
  scheme: "light" | "dark";
  colors: ThemeColors;
  shadows: ThemeShadows;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
};

const make = (scheme: "light" | "dark"): Theme => ({
  scheme,
  colors: scheme === "dark" ? darkColors : lightColors,
  shadows: scheme === "dark" ? darkShadows : lightShadows,
  spacing,
  radius,
  typography,
});

const themes = { light: make("light"), dark: make("dark") };

const toNavTheme = (t: Theme): NavTheme => {
  const base = t.scheme === "dark" ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: t.colors.accent,
      background: t.colors.background,
      card: t.colors.background,
      text: t.colors.foreground,
      border: t.colors.border,
      notification: t.colors.danger,
    },
  };
};

const navThemes = { light: toNavTheme(themes.light), dark: toNavTheme(themes.dark) };

const ThemeContext = createContext<Theme>(themes.light);

/** Uses the saved preference (system / light / dark) and themes Expo Router navigators too. */
export function AppThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const pref = useSettingsStore((s) => s.colorScheme);
  const scheme = pref === "system" ? (system === "dark" ? "dark" : "light") : pref;
  return (
    <ThemeContext.Provider value={themes[scheme]}>
      <NavigationThemeProvider value={navThemes[scheme]}>{children}</NavigationThemeProvider>
    </ThemeContext.Provider>
  );
}

export const useAppTheme = () => useContext(ThemeContext);

export { darkColors, lightColors, radius, spacing, typography };
export type { ThemeColors };
