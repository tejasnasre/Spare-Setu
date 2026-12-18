import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Icon, Text } from "@/components/ui";
import { num, unitFor } from "@/lib/format";
import { useStockRecommendations } from "@/lib/queries";
import { useTranslation } from "@/lib/i18n";
import type { StockRecommendation } from "@/lib/types";

function sourceKey(source: StockRecommendation["source"]) {
  if (source === "nearby_demand") return "recommendations.sourceNearby" as const;
  if (source === "sales_history") return "recommendations.sourceSales" as const;
  return "recommendations.sourceBoth" as const;
}

function statusKey(status: StockRecommendation["listingStatus"]) {
  if (status === "none") return "recommendations.statusNone" as const;
  if (status === "out_of_stock") return "recommendations.statusOut" as const;
  if (status === "low") return "recommendations.statusLow" as const;
  return "recommendations.statusInStock" as const;
}

function statusTone(status: StockRecommendation["listingStatus"]) {
  if (status === "out_of_stock") return "danger" as const;
  if (status === "low") return "warning" as const;
  if (status === "in_stock") return "success" as const;
  return "default" as const;
}

/** One suggestion card with the plain-language reasons behind the score. */
export function StockRecommendationCard({ item }: { item: StockRecommendation }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const s = item.signals;
  const reasons: string[] = [];
  if (s.requestsLast90d > 0) {
    reasons.push(tr(s.requestsLast90d === 1 ? "recommendations.requestsNearby_one" : "recommendations.requestsNearby_other", { count: num(s.requestsLast90d) }));
  }
  if (s.ownRequestsLast90d > 0) {
    reasons.push(tr(s.ownRequestsLast90d === 1 ? "recommendations.ownRequests_one" : "recommendations.ownRequests_other", { count: num(s.ownRequestsLast90d) }));
  }
  if (s.lineDownRequests > 0) {
    reasons.push(tr(s.lineDownRequests === 1 ? "recommendations.lineDown_one" : "recommendations.lineDown_other", { count: num(s.lineDownRequests) }));
  }
  if (s.unmetRequests > 0) {
    reasons.push(tr(s.unmetRequests === 1 ? "recommendations.unmet_one" : "recommendations.unmet_other", { count: num(s.unmetRequests) }));
  }
  if (s.ordersLast180d > 0) {
    reasons.push(
      tr(s.unitsSoldLast180d === 1 ? "recommendations.sold_one" : "recommendations.sold_other", {
        count: num(s.unitsSoldLast180d),
        unit: unitFor(s.unitsSoldLast180d, item.unit),
      }),
    );
  }

  const keepNoun = item.suggestedQuantity === 1 ? "recommendations.keep_one" : "recommendations.keep_other";
  const availableNoun = item.availableQuantity === 1 ? "recommendations.availableNote_one" : "recommendations.availableNote_other";
  const gapNoun = item.gapQuantity === 1 ? "recommendations.gapNote_one" : "recommendations.gapNote_other";

  function openAction() {
    if (item.inventoryItemId && item.listingStatus !== "none") {
      router.push(`/inventory/${item.inventoryItemId}`);
      return;
    }
    const params: Record<string, string> = {
      title: item.title,
      quantity: String(item.gapQuantity || item.suggestedQuantity),
      unit: item.unit,
    };
    if (item.partNumber) params.partNumber = item.partNumber;
    if (item.brandText) params.brand = item.brandText;
    router.push({ pathname: "/inventory/new", params });
  }

  const meta = [item.partNumber, item.brandText].filter(Boolean).join(" · ");
  const noteParts: string[] = [];
  if (item.availableQuantity > 0) {
    noteParts.push(tr(availableNoun, { count: num(item.availableQuantity), unit: unitFor(item.availableQuantity, item.unit) }));
  }
  if (item.listingStatus === "out_of_stock" || item.listingStatus === "low") {
    noteParts.push(tr(gapNoun, { count: num(item.gapQuantity), unit: unitFor(item.gapQuantity, item.unit) }));
  }

  return (
    <Card style={{ gap: t.spacing.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs, flexWrap: "wrap" }}>
        <Badge label={tr(sourceKey(item.source))} tone="accent" />
        <Badge label={tr(statusKey(item.listingStatus))} tone={statusTone(item.listingStatus)} />
      </View>
      <Text variant="heading" numberOfLines={2}>
        {item.title}
      </Text>
      {meta ? (
        <Text color="muted" numberOfLines={1}>
          {meta}
        </Text>
      ) : null}
      {reasons.length > 0 && (
        <View style={{ gap: t.spacing.xxs }}>
          {reasons.map((line) => (
            <Text key={line} variant="caption" color="muted">
              • {line}
            </Text>
          ))}
        </View>
      )}
      <View style={{ gap: t.spacing.xxs }}>
        <Text variant="label">{tr(keepNoun, { count: num(item.suggestedQuantity), unit: unitFor(item.suggestedQuantity, item.unit) })}</Text>
        {noteParts.length > 0 && (
          <Text variant="caption" color="muted">
            {noteParts.join(" · ")}
          </Text>
        )}
      </View>
      <Button
        title={
          item.listingStatus === "none"
            ? tr("recommendations.addToStock", { count: num(item.gapQuantity || item.suggestedQuantity) })
            : tr("recommendations.restockItem")
        }
        size="sm"
        onPress={openAction}
        style={{ alignSelf: "flex-start" }}
      />
    </Card>
  );
}

/** Compact entry point shown on the stock screen when there are suggestions. */
export function StockRecommendationsSummary() {
  const t = useAppTheme();
  const tr = useTranslation();
  const q = useStockRecommendations(true, 3);
  const items = q.data?.items ?? [];
  if (items.length === 0) return null;
  const count = items.length;
  const top = items[0]!;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push("/inventory/recommendations")}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <Card style={{ gap: t.spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <Icon name="trending" size={18} color="accent" />
          <Text variant="label" style={{ flex: 1 }}>
            {tr("recommendations.title")}
          </Text>
          <Badge label={tr(count === 1 ? "recommendations.summary_one" : "recommendations.summary_other", { count: num(count) })} tone="accent" />
          <Icon name="chevron" size={18} color="muted" />
        </View>
        <Text color="muted" numberOfLines={2}>
          {tr("recommendations.topSuggestion", { title: top.title })}
        </Text>
      </Card>
    </Pressable>
  );
}
