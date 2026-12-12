import { Pressable } from "react-native";
import { useAppTheme } from "@/theme";
import { Text } from "./text";

/** Selectable pill for filters and single-choice options. */
export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  const t = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: t.spacing.md,
        height: 36,
        justifyContent: "center",
        borderRadius: t.radius.full,
        backgroundColor: selected ? t.colors.accent : t.colors.surface,
        borderWidth: 1,
        borderColor: selected ? t.colors.accent : t.colors.border,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text variant="label" color={selected ? "accentForeground" : "foreground"}>
        {label}
      </Text>
    </Pressable>
  );
}
