import type { TextStyle } from "react-native";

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
