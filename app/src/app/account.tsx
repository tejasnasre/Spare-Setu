import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { signOut, useSession } from "@/lib/auth-client";
import { useDashboard, useMyBusinesses, useUnreadNotifications, useUpdateBusinessProfile } from "@/lib/queries";
import { api } from "@/lib/api";
import { useViewer } from "@/lib/session";
import { clearStoredPushToken, getStoredPushToken } from "@/lib/notifications/use-push-registration";
import { useSettingsStore, type ColorSchemePreference } from "@/stores";
import { useAppTheme } from "@/theme";
import { Avatar, Badge, Button, Card, ConfirmDialog, Icon, List, Notice, Screen, ScreenHeader, Switch, Text, type IconName } from "@/components/ui";
import { initials, label } from "@/lib/format";

export default function Account() {
  const t = useAppTheme();
  const { data: session } = useSession();
  const viewer = useViewer();
  const biz = useMyBusinesses(!!session);
  const dash = useDashboard(!!session && !!biz.data?.length);
  const updateProfile = useUpdateBusinessProfile();
  const colorScheme = useSettingsStore((s) => s.colorScheme);
  const setColorScheme = useSettingsStore((s) => s.setColorScheme);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const me = biz.data?.[0];
  const activeBusiness = viewer.business ?? me;
  const receivesRequests = activeBusiness?.acceptsRequests !== false;
  const status = dash.data?.verificationStatus ?? me?.verificationStatus ?? "pending";
  const unread = useUnreadNotifications(!!session);

  type RowItem = { icon: IconName; title: string; value?: number; to: string };
  const buying: RowItem[] = [
    { icon: "box", title: "Open requests", value: dash.data?.buyer.openRequests, to: "/orders?tab=requests" },
    { icon: "bell", title: "Offers waiting", value: dash.data?.buyer.awaitingDecision, to: "/orders?tab=requests" },
    { icon: "orders", title: "Active orders", value: dash.data?.buyer.activeOrders, to: "/orders?tab=buying" },
  ];
  const selling: RowItem[] = [
    { icon: "bell", title: "New requests for you", value: dash.data?.seller.newRequests, to: "/incoming" },
    { icon: "orders", title: "Orders to confirm", value: dash.data?.seller.ordersToConfirm, to: "/orders?tab=selling" },
    { icon: "box", title: "Active listings", value: dash.data?.seller.activeListings, to: "/inventory" },
  ];

  const rows = (items: RowItem[]) =>
    items.map((r) => (
      <List.Item key={r.title} onPress={() => router.push(r.to as never)}>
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

  const appearanceModes: { value: ColorSchemePreference; icon: IconName; title: string; subtitle: string }[] = [
    { value: "system", icon: "contrast", title: "Match device", subtitle: "Follow your phone's light or dark setting" },
    { value: "light", icon: "sun", title: "Light", subtitle: "Always light" },
    { value: "dark", icon: "moon", title: "Dark", subtitle: "Always dark" },
  ];
  const appearance = (
    <List>
      <List.Section>
        <List.Section.Title>Appearance</List.Section.Title>
        <List.Section.Content>
          {appearanceModes.map((m) => {
            const selected = colorScheme === m.value;
            return (
              <List.Item key={m.value} onPress={() => setColorScheme(m.value)}>
                <List.Item.Icon>
                  <Icon name={m.icon} size={20} color="muted" />
                </List.Item.Icon>
                <List.Item.Content>
                  <List.Item.Title>{m.title}</List.Item.Title>
                  <List.Item.Subtitle>{m.subtitle}</List.Item.Subtitle>
                </List.Item.Content>
                {selected ? <Icon name="check" size={22} color="accent" /> : null}
              </List.Item>
            );
          })}
        </List.Section.Content>
      </List.Section>
    </List>
  );

  if (!session)
    return (
      <Screen scroll header={<ScreenHeader title="Account" />} style={{ gap: t.spacing.xl }}>
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="title">Welcome</Text>
          <Text color="muted">Browse freely. Sign in to order, post requests, and sell your spare stock.</Text>
        </View>
        <Button title="Sign in or create account" size="lg" onPress={() => router.push("/sign-in")} />
        {appearance}
      </Screen>
    );

  return (
    <Screen scroll header={<ScreenHeader title="Account" />} style={{ gap: t.spacing.xl }}>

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
          <List.Section.Content>
            <List.Item onPress={() => router.push("/notifications")}>
              <List.Item.Icon>
                <Icon name="bell" size={20} color="muted" />
              </List.Item.Icon>
              <List.Item.Content>
                <List.Item.Title>Notifications</List.Item.Title>
              </List.Item.Content>
              <List.Item.Value>{unread > 0 ? unread : "–"}</List.Item.Value>
              <List.Item.Chevron />
            </List.Item>
          </List.Section.Content>
        </List.Section>
        <List.Section>
          <List.Section.Title>Buying</List.Section.Title>
          <List.Section.Content>{rows(buying)}</List.Section.Content>
        </List.Section>
        <List.Section>
          <List.Section.Title>Selling</List.Section.Title>
          <List.Section.Content>{rows(selling)}</List.Section.Content>
        </List.Section>
      </List>

      <Card style={{ gap: t.spacing.sm }}>
        <Switch
          checked={receivesRequests}
          disabled={!activeBusiness || updateProfile.isPending}
          onCheckedChange={(checked) => updateProfile.mutate({ acceptsRequests: checked })}
        >
          <Switch.Content>
            <Switch.Label>Receive quote requests</Switch.Label>
            <Switch.Description>
              Get matched when nearby buyers post requests. Turn off if your business only buys.
            </Switch.Description>
          </Switch.Content>
          <Switch.Track>
            <Switch.Thumb />
          </Switch.Track>
        </Switch>
        {updateProfile.error && (
          <Notice tone="destructive" title="Couldn't update preference">
            {updateProfile.error.message}
          </Notice>
        )}
      </Card>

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
          const token = getStoredPushToken();
          if (token) {
            void api("/v1/me/push-tokens", { method: "DELETE", body: { token } })
              .catch(() => undefined)
              .finally(clearStoredPushToken);
          }
          void signOut().then(() => router.navigate("/"));
        }}
      />
    </Screen>
  );
}
