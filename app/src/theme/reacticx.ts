/**
 * Maps our "Amber Minimal" tokens onto the palettes the Reacticx primitives
 * (src/shared/components) expect. The components keep their animations and
 * APIs; every color now comes from here, so light/dark and future palette
 * changes stay in one place (docs/design-system.md).
 */
import { useAppTheme } from "@/theme";
import { darkColors, lightColors, type ThemeColors } from "./colors";
import type { IAlertPalette, TAlertVariant } from "@/shared/components/alert/types";
import type { IDialogPalette } from "@/shared/components/dialog/types";
import type { IListPalette } from "@/shared/components/list/types";
import type { ISwitchPalette } from "@/shared/components/switch/types";
import type { ITabsPalette } from "@/shared/components/tabs/types";

export type Scheme = "light" | "dark";

/** `theme` prop wins if given, else the app's current scheme. */
export function useScheme(theme?: Scheme): Scheme {
  const app = useAppTheme().scheme;
  return theme ?? app;
}

const colorsFor = (s: Scheme): ThemeColors => (s === "dark" ? darkColors : lightColors);

/** Hex (#rrggbb) + alpha → rgba(). Tokens are all 6-digit hex. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function alertPalette(s: Scheme, variant: TAlertVariant): IAlertPalette {
  const c = colorsFor(s);
  const tone = { default: c.muted, destructive: c.danger, success: c.success, warning: c.accent }[variant];
  return {
    bg: variant === "default" ? c.default : alpha(tone, s === "dark" ? 0.12 : 0.08),
    border: variant === "default" ? c.border : alpha(tone, 0.3),
    icon: variant === "default" ? c.foreground : tone,
    iconBg: alpha(variant === "default" ? c.muted : tone, 0.14),
    title: c.foreground,
    description: c.muted,
  };
}

export function dialogPalette(s: Scheme): IDialogPalette {
  const c = colorsFor(s);
  return {
    scrim: s === "dark" ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.35)",
    surface: c.overlay,
    border: c.border,
    title: c.overlayForeground,
    description: c.muted,
    close: c.foreground,
    closeBg: c.default,
  };
}

export function listPalette(s: Scheme): IListPalette {
  const c = colorsFor(s);
  return {
    cardBg: c.surface,
    cardBorder: c.border,
    separator: c.divider,
    header: c.muted,
    footer: c.muted,
    text: c.surfaceForeground,
    secondaryText: c.muted,
    chevron: c.muted,
    destructive: c.danger,
    highlight: alpha(c.accent, 0.08),
  };
}

export function switchPalette(s: Scheme): ISwitchPalette {
  const c = colorsFor(s);
  return {
    trackOff: c.fieldBackground,
    trackOn: c.accent,
    border: c.border,
    thumb: "#ffffff",
    label: c.foreground,
    description: c.muted,
  };
}

export function tabsPalette(s: Scheme): ITabsPalette {
  const c = colorsFor(s);
  return {
    listBg: c.fieldBackground,
    indicator: c.segment,
    underline: c.accent,
    activeText: c.segmentForeground,
    inactiveText: c.muted,
    accent: alpha(c.accent, 0.1),
  };
}

export function avatarBackground(s: Scheme): string {
  return colorsFor(s).fieldBackground;
}
