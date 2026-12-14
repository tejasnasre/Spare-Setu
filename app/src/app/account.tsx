import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { signOut, useSession } from "@/lib/auth-client";
import { useDashboard, useMyBusinesses } from "@/lib/queries";
import { useSettingsStore, type ColorSchemePreference } from "@/stores";
import { useAppTheme } from "@/theme";
import { Avatar, Badge, Button, ConfirmDialog, Icon, List, Screen, Tabs, Text, type IconName } from "@/components/ui";
import { initials, label } from "@/lib/format";

export default function Account() {
  const t = useAppTheme();
  const { data: session } = useSession();
  const biz = useMyBusinesses(!!session);
  const dash = useDashboard(!!session && !!biz.data?.length);
  const colorScheme = useSettingsStore((s) => s.colorScheme);
  const setColorScheme = useSettingsStore((s) => s.setColorScheme);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const me = biz.data?.[0];
  const status = dash.data?.verificationStatus ?? me?.verificationStatus ?? "pending";

  const buying: { icon: IconName; title: string; value?: number }[] = [
    { icon: "box", title: "Open requests", value: dash.data?.buyer.openRequests },
    { icon: "bell", title: "Offers waiting", value: dash.data?.buyer.awaitingDecision },
    { icon: "orders", title: "Active orders", value: dash.data?.buyer.activeOrders },
  ];
  const selling: { icon: IconName; title: string; value?: number }[] = [
    { icon: "bell", title: "New requests for you", value: dash.data?.seller.newRequests },
    { icon: "orders", title: "Orders to confirm", value: dash.data?.seller.ordersToConfirm },
    { icon: "box", title: "Active listings", value: dash.data?.seller.activeListings },
  ];

  const rows = (items: typeof buying) =>
    items.map((r) => (
      <List.Item key={r.title} onPress={() => router.push("/orders")}>
        <List.Item.Icon>
          <Icon name={r.icon} size={20} color="muted" />
        </List.Item.Icon>
        <List.Item.Content>
          <List.Item.Title>{r.title}</List.Item.Title>
        </List.Item.Content>
        <List.Item.Value>{r.value ?? "–"}</List.Item.Value>
        <List.Item.Chevron />
      </List.Item>
    ));

  const appearance = (
    <View style={{ gap: t.spacing.sm }}>
      <Text variant="label" color="muted">
        Appearance
      </Text>
      <Tabs value={colorScheme} onValueChange={(v) => setColorScheme(v as ColorSchemePreference)}>
        <Tabs.List>
          <Tabs.Tab value="system">System</Tabs.Tab>
          <Tabs.Tab value="light">Light</Tabs.Tab>
          <Tabs.Tab value="dark">Dark</Tabs.Tab>
        </Tabs.List>
      </Tabs>
    </View>
  );

  if (!session)
    return (
      <Screen scroll edges={["bottom"]} style={{ gap: t.spacing.xl }}>
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="title">Welcome</Text>
          <Text color="muted">Browse freely. Sign in to order, post requests, and sell your spare stock.</Text>
        </View>
        <Button title="Sign in or create account" size="lg" onPress={() => router.push("/sign-in")} />
        {appearance}
      </Screen>
    );

  return (
    <Screen scroll edges={["bottom"]} style={{ gap: t.spacing.xl }}>

      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
        <Avatar size={56}>
          <Avatar.Fallback>
            <Text variant="heading">{initials(me?.name)}</Text>
          </Avatar.Fallback>
        </Avatar>
        <View style={{ flex: 1, gap: t.spacing.xxs }}>
          <Text variant="heading" numberOfLines={1}>
            {me?.name}
          </Text>
          <Text variant="caption" color="muted" numberOfLines={1}>
            {session?.user.name} · {me ? label(me.role) : ""} · {session?.user.email}
          </Text>
        </View>
        <Badge label={label(status)} tone={status === "verified" ? "success" : status === "rejected" ? "danger" : "warning"} />
      </View>

      <List>
        <List.Section>
          <List.Section.Title>Buying</List.Section.Title>
          <List.Section.Content>{rows(buying)}</List.Section.Content>
        </List.Section>
        <List.Section>
          <List.Section.Title>Selling</List.Section.Title>
          <List.Section.Content>{rows(selling)}</List.Section.Content>
        </List.Section>
      </List>

      {appearance}

      <List>
        <List.Section>
          <List.Section.Content>
            <List.Item destructive onPress={() => setConfirmSignOut(true)}>
              <List.Item.Icon>
                <Icon name="logout" size={20} color="danger" />
              </List.Item.Icon>
              <List.Item.Content>
                <List.Item.Title>Sign out</List.Item.Title>
              </List.Item.Content>
            </List.Item>
          </List.Section.Content>
        </List.Section>
      </List>

      <ConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title="Sign out?"
        description="You'll need your email and password to sign back in."
        confirmLabel="Sign out"
        tone="danger"
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut().then(() => router.navigate("/"));
        }}
      />
    </Screen>
  );
}
