import type { TextStyle } from "react-native";
import { fontFamilies } from "./fonts";

/** 4pt spacing scale */
export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
  "3xl": 48,
} as const;

export const radius = {
  none: 0,
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  full: 9999,
} as const;

export const typography = {
  display: { fontSize: 32, lineHeight: 38, fontFamily: fontFamilies["700"], letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 30, fontFamily: fontFamilies["700"], letterSpacing: -0.3 },
  heading: { fontSize: 18, lineHeight: 24, fontFamily: fontFamilies["600"] },
  body: { fontSize: 16, lineHeight: 22, fontFamily: fontFamilies["400"] },
  label: { fontSize: 14, lineHeight: 20, fontFamily: fontFamilies["500"] },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilies["400"] },
} as const satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;
