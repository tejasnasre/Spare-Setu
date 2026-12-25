import { View } from "react-native";
import { useAppTheme } from "@/theme";
import { Icon, Text } from "@/components/ui";
import { useTranslation } from "@/lib/i18n";

/**
 * Stands where a business name would be while it is hidden (private mode). The bars look like a blurred
 * name but there is nothing behind them: the API never sends it. Flat shapes, no blur, for low-end phones.
 */
export function HiddenParty({ side, verified, compact }: { side: "buyer" | "seller"; verified?: boolean; compact?: boolean }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const bar = (width: number, opacity: number) => <View style={{ width, height: compact ? 8 : 12, borderRadius: t.radius.sm, backgroundColor: t.colors.muted, opacity }} />;
  return (
    <View accessible accessibilityLabel={`${tr(`privacy.${side}`)}, ${tr("privacy.nameHidden")}${verified ? `, ${tr("privacy.verifiedBy")}` : ""}`} style={{ gap: t.spacing.xs }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
        <Icon name="lock" size={compact ? 13 : 16} color="muted" />
        {bar(compact ? 44 : 72, 0.35)}
        {bar(compact ? 28 : 44, 0.22)}
        <Text variant="caption" color="muted">
          {tr("privacy.nameHidden")}
        </Text>
      </View>
      {verified && !compact ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
          <Icon name="verified" size={14} color="accent" />
          <Text variant="caption" color="muted">
            {tr("privacy.verifiedBy")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
