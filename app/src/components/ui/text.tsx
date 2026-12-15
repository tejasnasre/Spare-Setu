import { StyleSheet, Text as RNText, type TextProps as RNTextProps } from "react-native";
import { useAppTheme, type ThemeColors } from "@/theme";
import { fontFamilyForWeight, variantWeights } from "@/theme/fonts";
import { isDevanagariLocale, useEffectiveLocale } from "@/lib/i18n";
import type { TypographyVariant } from "@/theme/tokens";

export type TextProps = RNTextProps & {
  variant?: TypographyVariant;
  color?: keyof ThemeColors;
};

export function Text({ variant = "body", color = "foreground", style, ...rest }: TextProps) {
  const t = useAppTheme();
  const devanagari = isDevanagariLocale(useEffectiveLocale());
  // A `fontWeight` passed in `style` is mapped to the matching Geist family
  // (or Noto Sans Devanagari in Marathi/Hindi, where Geist lacks the glyphs).
  const { fontWeight } = StyleSheet.flatten(style) ?? {};
  const weight = fontWeight ?? variantWeights[variant];
  return (
    <RNText
      style={[
        t.typography[variant],
        { color: t.colors[color] },
        style,
        { fontFamily: fontFamilyForWeight(weight, devanagari), fontWeight: undefined },
      ]}
      {...rest}
    />
  );
}
