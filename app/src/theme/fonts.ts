import { Platform, type TextStyle } from "react-native";

/**
 * Geist, embedded at build time by the expo-font config plugin (app.json).
 * Each weight is its own family, named by PostScript name (= file name), which
 * works on both iOS and Android. Pick the family by weight instead of setting
 * `fontWeight`, because Android won't synthesize weights for custom fonts.
 */
export const fontFamilies = {
  "100": "Geist-Thin",
  "200": "Geist-ExtraLight",
  "300": "Geist-Light",
  "400": "Geist-Regular",
  "500": "Geist-Medium",
  "600": "Geist-SemiBold",
  "700": "Geist-Bold",
  "800": "Geist-ExtraBold",
  "900": "Geist-Black",
} as const;

type Weight = NonNullable<TextStyle["fontWeight"]>;

const aliases: Record<string, keyof typeof fontFamilies> = {
  normal: "400",
  bold: "700",
  ultralight: "200",
  thin: "100",
  light: "300",
  regular: "400",
  medium: "500",
  semibold: "600",
  condensedBold: "700",
  condensed: "400",
  heavy: "800",
  black: "900",
};

export function fontForWeight(weight: Weight | undefined = "400"): string {
  const key = (aliases[String(weight)] ?? String(weight)) as keyof typeof fontFamilies;
  return fontFamilies[key] ?? fontFamilies["400"];
}

/**
 * Geist has no Devanagari glyphs, so Marathi/Hindi text uses Noto Sans
 * Devanagari (OFL, bundled in assets/font/NotoSansDevanagari). Weights map
 * onto the closest bundled weight.
 *
 * Cross-platform naming gotcha: the bundled files are named by weight number
 * (NotoSansDevanagari-700.ttf) but their internal PostScript name is
 * NotoSansDevanagari-Bold. expo-font registers custom fonts by PostScript
 * name on iOS but by file name on Android, so each platform needs a different
 * family string for the SAME file. Without this split, Android couldn't find
 * the weighted families and fell back to the system font at regular weight
 * (Marathi/Hindi looked un-bold). Geist isn't affected because its file names
 * already equal their PostScript names.
 */
export const devanagariFontFamilies = Platform.select({
  android: {
    "100": "NotoSansDevanagari-400",
    "200": "NotoSansDevanagari-400",
    "300": "NotoSansDevanagari-400",
    "400": "NotoSansDevanagari-400",
    "500": "NotoSansDevanagari-500",
    "600": "NotoSansDevanagari-600",
    "700": "NotoSansDevanagari-700",
    "800": "NotoSansDevanagari-800",
    "900": "NotoSansDevanagari-800",
  },
  default: {
    "100": "NotoSansDevanagari-Regular",
    "200": "NotoSansDevanagari-Regular",
    "300": "NotoSansDevanagari-Regular",
    "400": "NotoSansDevanagari-Regular",
    "500": "NotoSansDevanagari-Medium",
    "600": "NotoSansDevanagari-SemiBold",
    "700": "NotoSansDevanagari-Bold",
    "800": "NotoSansDevanagari-ExtraBold",
    "900": "NotoSansDevanagari-ExtraBold",
  },
}) as Record<"100" | "200" | "300" | "400" | "500" | "600" | "700" | "800" | "900", string>;

/** App font family for a weight, honouring the Devanagari script when needed. */
export function fontFamilyForWeight(weight: Weight | undefined, devanagari: boolean): string {
  if (!devanagari) return fontForWeight(weight);
  const key = (aliases[String(weight)] ?? String(weight)) as keyof typeof devanagariFontFamilies;
  return devanagariFontFamilies[key] ?? devanagariFontFamilies["400"];
}

/** Default weight per typography variant (mirrors tokens.ts), used when the
 *  caller doesn't pass an explicit fontWeight but the script needs swapping. */
export const variantWeights = {
  display: "700",
  title: "700",
  heading: "600",
  body: "400",
  label: "500",
  caption: "400",
} as const;
