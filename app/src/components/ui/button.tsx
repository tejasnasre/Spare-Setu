import { ActivityIndicator, Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { useAppTheme, type ThemeColors } from "@/theme";
import { Text } from "./text";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

export type ButtonProps = Omit<PressableProps, "style" | "children"> & {
  title: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

const palette: Record<Variant, { bg: keyof ThemeColors | null; fg: keyof ThemeColors }> = {
  primary: { bg: "accent", fg: "accentForeground" },
  secondary: { bg: "default", fg: "defaultForeground" },
  ghost: { bg: null, fg: "foreground" },
  danger: { bg: "danger", fg: "dangerForeground" },
};

const heights: Record<Size, number> = { sm: 36, md: 44, lg: 52 };

export function Button({ title, variant = "primary", size = "md", loading, disabled, style, ...rest }: ButtonProps) {
  const t = useAppTheme();
  const { bg, fg } = palette[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        {
          height: heights[size],
          paddingHorizontal: size === "sm" ? t.spacing.md : t.spacing.lg,
          borderRadius: t.radius.md,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: t.spacing.sm,
          backgroundColor: bg ? t.colors[bg] : "transparent",
          borderWidth: variant === "secondary" ? 1 : 0,
          borderColor: t.colors.border,
          opacity: isDisabled ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
      {...rest}
    >
      {loading && <ActivityIndicator size="small" color={t.colors[fg]} />}
      <Text variant="label" color={fg} style={{ fontWeight: "600" }}>
        {title}
      </Text>
    </Pressable>
  );
}
