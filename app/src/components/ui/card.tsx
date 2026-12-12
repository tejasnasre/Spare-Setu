import { View, type ViewProps } from "react-native";
import { useAppTheme } from "@/theme";

export type CardProps = ViewProps & { variant?: "surface" | "overlay" };

/** `surface` for in-page containers, `overlay` for floating ones (sheets, popovers). */
export function Card({ variant = "surface", style, ...rest }: CardProps) {
  const t = useAppTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.colors[variant],
          borderRadius: t.radius.lg,
          padding: t.spacing.lg,
          gap: t.spacing.sm,
          boxShadow: t.shadows[variant],
          borderWidth: t.scheme === "dark" ? 1 : 0,
          borderColor: t.colors.border,
        },
        style,
      ]}
      {...rest}
    />
  );
}
