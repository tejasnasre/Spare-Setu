/**
 * "Amber Minimal" palette — converted from the OKLCH source tokens to sRGB hex
 * (React Native has no oklch() support). Source OKLCH value noted per token.
 */
export const lightColors = {
  background: "#ffffff", // oklch(1 0 0)
  foreground: "#262626", // oklch(0.269 0 0)

  /** Non-overlay containers: cards, accordions, disclosure groups */
  surface: "#ffffff", // oklch(1 0 0)
  surfaceForeground: "#262626",

  /** Floating containers: dialogs, popovers, sheets, menus */
  overlay: "#ffffff",
  overlayForeground: "#262626",

  muted: "#6b7280", // oklch(0.551 0.023 264)

  default: "#f9fafb", // oklch(0.985 0.002 249)
  defaultForeground: "#262626",

  accent: "#f59e0a", // oklch(0.769 0.165 70)
  accentForeground: "#000000",

  fieldBackground: "#e5e7eb", // oklch(0.928 0.006 265)
  fieldForeground: "#262626",
  fieldPlaceholder: "#6b7280", // var(--muted)
  fieldBorder: "transparent",

  success: "#2dc08e", // oklch(0.72 0.14 165)
  successForeground: "#002d18", // oklch(0.25 0.08 165)
  warning: "#dbb155", // oklch(0.78 0.12 85)
  warningForeground: "#402900", // oklch(0.3 0.08 85)
  danger: "#ef4445", // oklch(0.637 0.208 25)
  dangerForeground: "#ffffff",

  segment: "#ffffff",
  segmentForeground: "#262626",

  border: "#e5e7eb", // oklch(0.928 0.006 265)
  divider: "#e5e7eb",
  link: "#f59e0a",
};

export type ThemeColors = typeof lightColors;

export const darkColors: ThemeColors = {
  background: "#171717", // oklch(0.205 0 0)
  foreground: "#e5e5e5", // oklch(0.922 0 0)

  surface: "#262626", // oklch(0.269 0 0)
  surfaceForeground: "#e5e5e5",

  overlay: "#262626",
  overlayForeground: "#e5e5e5",

  muted: "#a3a3a3", // oklch(0.715 0 0)

  default: "#1f1f1f", // oklch(0.239 0 0)
  defaultForeground: "#e5e5e5",

  accent: "#f59e0a", // oklch(0.769 0.165 70)
  accentForeground: "#000000",

  fieldBackground: "#404040", // oklch(0.371 0 0)
  fieldForeground: "#e5e5e5",
  fieldPlaceholder: "#a3a3a3",
  fieldBorder: "transparent",

  success: "#00b67f", // oklch(0.68 0.16 165)
  successForeground: "#eaf0ed", // oklch(0.95 0.008 165)
  warning: "#d0a92d", // oklch(0.75 0.14 90)
  warningForeground: "#1d1500", // oklch(0.2 0.04 90)
  danger: "#ef4445", // oklch(0.637 0.208 25)
  dangerForeground: "#ffffff",

  segment: "#262626",
  segmentForeground: "#e5e5e5",

  border: "#404040", // oklch(0.371 0 0)
  divider: "#404040",
  link: "#f59e0a",
};
