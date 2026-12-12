import { View } from "react-native";
import { useAppTheme } from "@/theme";
import { Text } from "./text";

type Tone = "default" | "accent" | "success" | "warning" | "danger";

export function Badge({ label, tone = "default" }: { label: string; tone?: Tone }) {
  const t = useAppTheme();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: t.spacing.sm,
        paddingVertical: t.spacing.xxs,
        borderRadius: t.radius.full,
        backgroundColor: t.colors[tone],
        borderWidth: tone === "default" ? 1 : 0,
        borderColor: t.colors.border,
      }}
    >
      <Text variant="caption" color={`${tone}Foreground`} style={{ fontWeight: "600" }}>
        {label}
      </Text>
    </View>
  );
}
