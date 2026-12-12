import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";
import { Avatar, Card, Icon, Notice, Text, type IconName } from "@/components/ui";
import { initials } from "@/lib/format";
import { EmptyState, RequestRow, SearchBar, SectionHeader } from "@/components/shop";
import { useCategories, useDashboard, useMyBusinesses, useMyRequests } from "@/lib/queries";

/**
 * Store-style home: search first, one big "line down" action, then shortcuts,
 * categories and what needs attention. Everything is ≤ 2 taps from here.
 */
export default function Home() {
  const t = useAppTheme();
  const biz = useMyBusinesses(true);
  const dash = useDashboard();
  const cats = useCategories();
  const reqs = useMyRequests();
  const me = biz.data?.[0];
  const verified = dash.data?.verificationStatus === "verified";

  const refresh = () => void Promise.all([dash.refetch(), reqs.refetch(), cats.refetch()]);

  const shortcuts: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: "add", label: "Request", onPress: () => router.push("/request") },
    { icon: "camera", label: "Photo", onPress: () => router.push("/camera") },
    { icon: "mic", label: "Voice", onPress: () => router.push("/audio") },
    { icon: "orders", label: "Orders", onPress: () => router.push("/orders") },
  ];

  const stats = [
    { label: "Open requests", value: dash.data?.buyer.openRequests },
    { label: "Offers waiting", value: dash.data?.buyer.awaitingDecision },
    { label: "Active orders", value: dash.data?.buyer.activeOrders },
  ];

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      {/* Header: business + verification + alerts */}
      <View style={{ paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.sm, paddingBottom: t.spacing.md, gap: t.spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <Avatar size={40}>
            <Avatar.Fallback>
              <Text variant="label" style={{ fontWeight: "600" }}>
                {initials(me?.name)}
              </Text>
            </Avatar.Fallback>
          </Avatar>
          <View style={{ flex: 1 }}>
            <Text variant="caption" color="muted">
              Buying as
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
              <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
                {me?.name ?? "Your business"}
              </Text>
              {verified && <Icon name="verified" size={16} color="accent" />}
            </View>
          </View>
          <Pressable accessibilityLabel="Notifications" hitSlop={10} onPress={() => router.push("/orders")}>
            <Icon name="bell" />
          </Pressable>
        </View>
        <SearchBar onPress={() => router.push("/search")} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: t.spacing.lg, paddingTop: 0, gap: t.spacing.xl }}
        refreshControl={<RefreshControl refreshing={dash.isRefetching} onRefresh={refresh} tintColor={t.colors.accent} />}
      >
        {/* Hero action */}
        <Pressable onPress={() => router.push({ pathname: "/request", params: { urgency: "line_down" } })}>
          <View style={{ backgroundColor: t.colors.accent, borderRadius: t.radius.lg, padding: t.spacing.lg, gap: t.spacing.xs }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
              <Icon name="bolt" color="accentForeground" size={18} />
              <Text variant="label" color="accentForeground">
                Machine down?
              </Text>
            </View>
            <Text variant="title" color="accentForeground">
              Get offers from nearby sellers in minutes
            </Text>
            <Text color="accentForeground">Tell us the part. We alert every seller around you.</Text>
          </View>
        </Pressable>

        {dash.data && !verified && (
          <Notice tone="warning" title="Business not verified yet">
            Verification lets you place orders and sell. You can still post up to 3 requests.
          </Notice>
        )}

        {/* Shortcuts */}
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {shortcuts.map((s) => (
            <Pressable key={s.label} onPress={s.onPress} style={{ alignItems: "center", gap: t.spacing.xs, width: 72 }}>
              <View style={{ width: 56, height: 56, borderRadius: t.radius.lg, backgroundColor: t.colors.default, borderWidth: 1, borderColor: t.colors.border, alignItems: "center", justifyContent: "center" }}>
                <Icon name={s.icon} color="accent" />
              </View>
              <Text variant="caption">{s.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Status strip */}
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          {stats.map((s) => (
            <Card key={s.label} style={{ flex: 1, padding: t.spacing.md, gap: t.spacing.xxs }}>
              <Text variant="title">{s.value ?? "–"}</Text>
              <Text variant="caption" color="muted">
                {s.label}
              </Text>
            </Card>
          ))}
        </View>

        {/* Categories */}
        {!!cats.data?.length && (
          <View style={{ gap: t.spacing.md }}>
            <SectionHeader title="Shop by category" />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
              {cats.data.slice(0, 8).map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => router.push({ pathname: "/search", params: { q: c.name } })}
                  style={{ width: "23.5%", aspectRatio: 1, borderRadius: t.radius.md, backgroundColor: t.colors.default, borderWidth: 1, borderColor: t.colors.border, padding: t.spacing.sm, justifyContent: "space-between" }}
                >
                  <Icon name="grid" color="accent" size={20} />
                  <Text variant="caption" numberOfLines={2} style={{ fontWeight: "500" }}>
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Recent requests */}
        <View style={{ gap: t.spacing.md }}>
          <SectionHeader title="Your requests" action={reqs.data?.items.length ? "See all" : undefined} onAction={() => router.push("/orders")} />
          {reqs.data?.items.length ? (
            reqs.data.items.slice(0, 3).map((r) => <RequestRow key={r.id} r={r} onPress={() => router.push(`/requests/${r.id}`)} />)
          ) : (
            <EmptyState icon="box" title="No requests yet" body="Need a part? Post a request and sellers nearby will send offers." />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
