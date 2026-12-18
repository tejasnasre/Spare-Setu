import { RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading } from "@/components/shop";
import { SignInPrompt } from "@/components/shop/catalog";
import { StockRecommendationCard } from "@/components/inventory/recommendations";
import { useStockRecommendations } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { num } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";

/** Stock suggestions: what this business should keep on the shelf, with reasons. */
export default function StockRecommendationsScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const q = useStockRecommendations(viewer.ready, 30);

  if (!viewer.ready) {
    return (
      <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
        <SignInPrompt icon="trending" title={tr("recommendations.signInTitle")} body={tr("recommendations.signInBody")} />
      </SafeAreaView>
    );
  }

  const items = q.data?.items ?? [];
  return (
    <Screen
      scroll
      header={<ScreenHeader title={tr("recommendations.title")} />}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
      style={{ gap: t.spacing.lg }}
    >
      <View style={{ gap: t.spacing.xs }}>
        <Text color="muted">{tr("recommendations.subtitle")}</Text>
        {q.data && (
          <Text variant="caption" color="muted">
            {tr("recommendations.method", {
              radius: num(q.data.radiusKm),
              demandDays: num(q.data.demandWindowDays),
              salesDays: num(q.data.salesWindowDays),
            })}
          </Text>
        )}
      </View>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon="trending"
          title={tr("recommendations.noSuggestionsTitle")}
          body={tr("recommendations.noSuggestionsBody")}
          action={tr("inventory.addStock")}
          onAction={() => router.push("/inventory/new")}
        />
      ) : (
        <View style={{ gap: t.spacing.md }}>
          {items.map((item) => (
            <StockRecommendationCard key={item.key} item={item} />
          ))}
        </View>
      )}
    </Screen>
  );
}
