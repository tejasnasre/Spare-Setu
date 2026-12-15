import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Icon } from "./icon";
import { Text } from "./text";
import { useTranslation } from "@/lib/i18n";

/**
 * In-app header row: back button, centered title, optional right action.
 * Screens own their top safe-area (via Screen/SafeAreaView); no native headers.
 */
export function ScreenHeader({ title, showBack = true, right }: { title?: string; showBack?: boolean; right?: ReactNode }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm, minHeight: 44 }}>
      {showBack ? (
        <Pressable
          accessibilityLabel={tr("common.back")}
          hitSlop={12}
          onPress={() => router.back()}
          style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="back" size={22} />
        </Pressable>
      ) : null}
      <Text variant="heading" numberOfLines={1} style={{ flex: 1, textAlign: "center" }}>
        {title}
      </Text>
      {right ? <View style={{ minWidth: 36, alignItems: "flex-end" }}>{right}</View> : showBack ? <View style={{ width: 36 }} /> : null}
    </View>
  );
}
