import { StyleSheet, Text as RNText, type TextProps as RNTextProps } from "react-native";
import { useAppTheme, type ThemeColors } from "@/theme";
import { fontForWeight } from "@/theme/fonts";
import type { TypographyVariant } from "@/theme/tokens";

export type TextProps = RNTextProps & {
  variant?: TypographyVariant;
  color?: keyof ThemeColors;
};

export function Text({ variant = "body", color = "foreground", style, ...rest }: TextProps) {
  const t = useAppTheme();
  // A `fontWeight` passed in `style` is mapped to the matching Geist family.
  const { fontWeight } = StyleSheet.flatten(style) ?? {};
  return (
    <RNText
      style={[
        t.typography[variant],
        { color: t.colors[color] },
        style,
        fontWeight && { fontFamily: fontForWeight(fontWeight), fontWeight: undefined },
      ]}
      {...rest}
    />
  );
}
