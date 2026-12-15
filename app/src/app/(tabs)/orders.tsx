import { useViewer } from "@/lib/session";
import { SignInPrompt } from "@/components/shop/catalog";
import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { LegendList } from "@legendapp/list/react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Tabs, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, OrderRow, RequestRow } from "@/components/shop";
import { useMyRequests, useOrders } from "@/lib/queries";
import { useTranslation } from "@/lib/i18n";

type Tab = "requests" | "buying" | "selling";

/** Requests (waiting for offers) and orders (in progress) in one place. */
function OrdersScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab: Tab = params.tab === "buying" || params.tab === "selling" ? params.tab : "requests";
  const [tab, setTab] = useState<Tab>(initialTab);
  const [lastParamTab, setLastParamTab] = useState<string | undefined>(params.tab);
  if (params.tab !== lastParamTab) {
    setLastParamTab(params.tab);
    if (params.tab === "buying" || params.tab === "selling" || params.tab === "requests") setTab(params.tab);
  }
  const reqs = useMyRequests();
  const buying = useOrders("buyer");
  const selling = useOrders("seller");
  const q = tab === "requests" ? reqs : tab === "buying" ? buying : selling;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ padding: t.spacing.lg, paddingBottom: t.spacing.sm, gap: t.spacing.md }}>
        <Text variant="title">{tr("ordersTab.title")}</Text>
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <Tabs.List>
            <Tabs.Tab value="requests">{tr("ordersTab.requestsTab")}</Tabs.Tab>
            <Tabs.Tab value="buying">{tr("ordersTab.buyingTab")}</Tabs.Tab>
            <Tabs.Tab value="selling">{tr("ordersTab.sellingTab")}</Tabs.Tab>
          </Tabs.List>
        </Tabs>
      </View>
      {/* key={tab}: each tab renders a different row type, so start a fresh list instead of recycling across them */}
      <LegendList
        key={tab}
        data={(q.data?.items ?? []) as any[]}
        keyExtractor={(i) => i.id}
        estimatedItemSize={110}
        contentContainerStyle={{ padding: t.spacing.lg, paddingTop: t.spacing.sm, flexGrow: 1 }}
        ItemSeparatorComponent={() => <View style={{ height: t.spacing.md }} />}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
        renderItem={({ item }) =>
          tab === "requests" ? (
            <RequestRow r={item} onPress={() => router.push(`/requests/${item.id}`)} />
          ) : (
            <OrderRow o={item} onPress={() => router.push(`/orders/${item.id}`)} />
          )
        }
        ListEmptyComponent={
          q.isPending ? (
            <Loading />
          ) : q.error ? (
            <ErrorBox error={q.error} onRetry={() => q.refetch()} />
          ) : tab === "requests" ? (
            <EmptyState
              icon="box"
              title={tr("ordersTab.noRequestsTitle")}
              body={tr("ordersTab.noRequestsBody")}
              action={tr("home.postRequest")}
              onAction={() => router.push("/request")}
            />
          ) : (
            <EmptyState
              icon="orders"
              title={tab === "buying" ? tr("ordersTab.noPurchasesTitle") : tr("ordersTab.noSalesTitle")}
              body={tab === "buying" ? tr("ordersTab.purchasesBody") : tr("ordersTab.salesBody")}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

export default function Orders() {
  const viewer = useViewer();
  const t = useAppTheme();
  const tr = useTranslation();
  if (viewer.ready) return <OrdersScreen />;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <SignInPrompt icon="orders" title={tr("ordersTab.signInTitle")} body={tr("ordersTab.signInBody")} />
    </SafeAreaView>
  );
}
