import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { signOut, useSession } from "@/lib/auth-client";
import { useDashboard, useMyBusinesses, useUnreadNotifications, useUpdateBusinessProfile } from "@/lib/queries";
import { api } from "@/lib/api";
import { useViewer } from "@/lib/session";
import { clearStoredPushToken, getStoredPushToken } from "@/lib/notifications/use-push-registration";
import { useSettingsStore, type ColorSchemePreference, type LocalePreference } from "@/stores";
import { localeLabels, supportedLocales, useTranslation } from "@/lib/i18n";
import { useAppTheme } from "@/theme";
import { Avatar, Badge, Button, Card, ConfirmDialog, Icon, List, Notice, Screen, ScreenHeader, Switch, Text, type IconName } from "@/components/ui";
import { initials, num, roleLabel, verificationStatusLabel } from "@/lib/format";

export default function Account() {
  const t = useAppTheme();
  const tr = useTranslation();
  const { data: session } = useSession();
  const viewer = useViewer();
  const biz = useMyBusinesses(!!session);
  const dash = useDashboard(!!session && !!biz.data?.length);
  const updateProfile = useUpdateBusinessProfile();
  const colorScheme = useSettingsStore((s) => s.colorScheme);
  const setColorScheme = useSettingsStore((s) => s.setColorScheme);
  const localePref = useSettingsStore((s) => s.locale);
  const setLocale = useSettingsStore((s) => s.setLocale);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const me = biz.data?.[0];
  const activeBusiness = viewer.business ?? me;
  const receivesRequests = activeBusiness?.acceptsRequests !== false;
  const status = dash.data?.verificationStatus ?? me?.verificationStatus ?? "pending";
  const unread = useUnreadNotifications(!!session);

  type RowItem = { icon: IconName; title: string; value?: number; to: string };
  const buying: RowItem[] = [
    { icon: "box", title: tr("account.openRequests"), value: dash.data?.buyer.openRequests, to: "/orders?tab=requests" },
    { icon: "bell", title: tr("account.offersWaiting"), value: dash.data?.buyer.awaitingDecision, to: "/orders?tab=requests" },
    { icon: "orders", title: tr("account.activeOrders"), value: dash.data?.buyer.activeOrders, to: "/orders?tab=buying" },
  ];
  const selling: RowItem[] = [
    { icon: "bell", title: tr("account.newRequestsForYou"), value: dash.data?.seller.newRequests, to: "/inbox" },
    { icon: "orders", title: tr("account.ordersToConfirm"), value: dash.data?.seller.ordersToConfirm, to: "/orders?tab=selling" },
    { icon: "box", title: tr("account.activeListings"), value: dash.data?.seller.activeListings, to: "/stock" },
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
        <List.Item.Value>{r.value != null ? num(r.value) : "–"}</List.Item.Value>
        <List.Item.Chevron />
      </List.Item>
    ));

  const appearanceModes: { value: ColorSchemePreference; icon: IconName; title: string; subtitle: string }[] = [
    { value: "system", icon: "contrast", title: tr("account.matchDevice"), subtitle: tr("account.matchDeviceSubtitle") },
    { value: "light", icon: "sun", title: tr("account.light"), subtitle: tr("account.alwaysLight") },
    { value: "dark", icon: "moon", title: tr("account.dark"), subtitle: tr("account.alwaysDark") },
  ];
  const appearance = (
    <List>
      <List.Section>
        <List.Section.Title>{tr("account.appearance")}</List.Section.Title>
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

  const languageModes: { value: LocalePreference; icon: IconName; title: string; subtitle?: string }[] = [
    { value: "system", icon: "contrast", title: tr("language.matchDevice"), subtitle: tr("language.matchDeviceSubtitle") },
    ...supportedLocales.map((l) => ({ value: l as LocalePreference, icon: "check" as IconName, title: localeLabels[l] })),
  ];
  const language = (
    <List>
      <List.Section>
        <List.Section.Title>{tr("language.title")}</List.Section.Title>
        <List.Section.Content>
          <List.Item>
            <List.Item.Content>
              <List.Item.Subtitle>{tr("language.subtitle")}</List.Item.Subtitle>
            </List.Item.Content>
          </List.Item>
          {languageModes.map((m) => {
            const selected = localePref === m.value;
            return (
              <List.Item key={m.value} onPress={() => setLocale(m.value)}>
                <List.Item.Content>
                  <List.Item.Title>{m.title}</List.Item.Title>
                  {m.subtitle ? <List.Item.Subtitle>{m.subtitle}</List.Item.Subtitle> : null}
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
      <Screen scroll header={<ScreenHeader title={tr("account.title")} />} style={{ gap: t.spacing.xl }}>
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="title">{tr("account.welcome")}</Text>
          <Text color="muted">{tr("account.welcomeBody")}</Text>
        </View>
        <Button title={tr("account.signInOrCreate")} size="lg" onPress={() => router.push("/sign-in")} />
        {appearance}
        {language}
      </Screen>
    );

  return (
    <Screen scroll header={<ScreenHeader title={tr("account.title")} />} style={{ gap: t.spacing.xl }}>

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
            {session?.user.name} · {me ? roleLabel(me.role) : ""} · {session?.user.email}
          </Text>
        </View>
        <Badge label={verificationStatusLabel(status)} tone={status === "verified" ? "success" : status === "rejected" ? "danger" : "warning"} />
      </View>

      <List>
        <List.Section>
          <List.Section.Content>
            <List.Item onPress={() => router.push("/notifications")}>
              <List.Item.Icon>
                <Icon name="bell" size={20} color="muted" />
              </List.Item.Icon>
              <List.Item.Content>
                <List.Item.Title>{tr("account.notifications")}</List.Item.Title>
              </List.Item.Content>
              <List.Item.Value>{unread > 0 ? num(unread) : "–"}</List.Item.Value>
              <List.Item.Chevron />
            </List.Item>
          </List.Section.Content>
        </List.Section>
        <List.Section>
          <List.Section.Title>{tr("account.buying")}</List.Section.Title>
          <List.Section.Content>{rows(buying)}</List.Section.Content>
        </List.Section>
        <List.Section>
          <List.Section.Title>{tr("account.selling")}</List.Section.Title>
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
            <Switch.Label>{tr("account.receiveQuoteRequests")}</Switch.Label>
            <Switch.Description>{tr("account.receiveQuoteRequestsDescription")}</Switch.Description>
          </Switch.Content>
          <Switch.Track>
            <Switch.Thumb />
          </Switch.Track>
        </Switch>
        {updateProfile.error && (
          <Notice tone="destructive" title={tr("account.couldntUpdatePreference")}>
            {updateProfile.error.message}
          </Notice>
        )}
      </Card>

      {appearance}
      {language}

      <List>
        <List.Section>
          <List.Section.Content>
            <List.Item destructive onPress={() => setConfirmSignOut(true)}>
              <List.Item.Icon>
                <Icon name="logout" size={20} color="danger" />
              </List.Item.Icon>
              <List.Item.Content>
                <List.Item.Title>{tr("account.signOut")}</List.Item.Title>
              </List.Item.Content>
            </List.Item>
          </List.Section.Content>
        </List.Section>
      </List>

      <ConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title={tr("account.signOutConfirmTitle")}
        description={tr("account.signOutConfirmDescription")}
        confirmLabel={tr("account.signOut")}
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
