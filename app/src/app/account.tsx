import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { signOut, useSession } from "@/lib/auth-client";
import { useDashboard, useMyBusinesses, useUnreadNotifications, useUpdateBusinessProfile } from "@/lib/queries";
import { api } from "@/lib/api";
import { useViewer } from "@/lib/session";
import { clearStoredPushToken, getStoredPushToken } from "@/lib/notifications/use-push-registration";
import { useSettingsStore, type ColorSchemePreference, type LocalePreference } from "@/stores";
import { localeLabels, supportedLocales, useTranslation } from "@/lib/i18n";
import { useAppTheme } from "@/theme";
import { Avatar, Badge, ConfirmDialog, GrainFill, Icon, List, Notice, Screen, ScreenHeader, Sheet, Switch, Text, type IconName } from "@/components/ui";
import { initials, num, roleLabel, verificationStatusLabel } from "@/lib/format";
import { signInContact } from "@/lib/identity";
import { roleCan } from "@/lib/permissions";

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
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [sheet, setSheet] = useState<"appearance" | "language" | null>(null);
  const me = biz.data?.[0];
  const activeBusiness = viewer.business ?? me;
  const receivesRequests = activeBusiness?.acceptsRequests !== false;
  const privateMode = !!activeBusiness?.privateMode;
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
  const languageModes: { value: LocalePreference; title: string; subtitle?: string }[] = [
    { value: "system", title: tr("language.matchDevice"), subtitle: tr("language.matchDeviceSubtitle") },
    ...supportedLocales.map((l) => ({ value: l as LocalePreference, title: localeLabels[l] })),
  ];
  const appearanceIcon = appearanceModes.find((m) => m.value === colorScheme)?.icon ?? "contrast";

  // v3-style: one row per preference showing the current value; the choices live in a sheet.
  const preferences = (
    <List.Section>
      <List.Section.Title>{tr("account.preferences")}</List.Section.Title>
      <List.Section.Content>
        <List.Item onPress={() => setSheet("appearance")}>
          <List.Item.Icon>
            <Icon name={appearanceIcon} size={20} color="muted" />
          </List.Item.Icon>
          <List.Item.Content>
            <List.Item.Title>{tr("account.appearance")}</List.Item.Title>
          </List.Item.Content>
          <List.Item.Value>{appearanceModes.find((m) => m.value === colorScheme)?.title}</List.Item.Value>
          <List.Item.Chevron />
        </List.Item>
        <List.Item onPress={() => setSheet("language")}>
          <List.Item.Icon>
            <Icon name="globe" size={20} color="muted" />
          </List.Item.Icon>
          <List.Item.Content>
            <List.Item.Title>{tr("language.title")}</List.Item.Title>
          </List.Item.Content>
          <List.Item.Value>{languageModes.find((m) => m.value === localePref)?.title}</List.Item.Value>
          <List.Item.Chevron />
        </List.Item>
      </List.Section.Content>
    </List.Section>
  );

  // Select-style sheet: flat option rows (no card, no dividers); the chosen one is filled and ticked.
  const pick = <V extends string>(modes: { value: V; icon?: IconName; title: string; subtitle?: string }[], current: V, set: (v: V) => void, title: string) => (
    <View style={{ gap: t.spacing.md }}>
      <Text variant="title">{title}</Text>
      <View accessibilityRole="radiogroup" style={{ gap: t.spacing.xxs }}>
        {modes.map((m) => {
          const selected = current === m.value;
          return (
            <Pressable
              key={m.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                set(m.value);
                setSheet(null);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: t.spacing.md,
                paddingVertical: t.spacing.md,
                paddingHorizontal: t.spacing.md,
                borderRadius: t.radius.md,
                backgroundColor: selected ? t.colors.fieldBackground : "transparent",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              {m.icon ? <Icon name={m.icon} size={20} color={selected ? "accent" : "muted"} /> : null}
              <View style={{ flex: 1, gap: t.spacing.xxs }}>
                <Text variant="body" style={{ fontWeight: selected ? "600" : "400" }}>
                  {m.title}
                </Text>
                {m.subtitle ? (
                  <Text variant="caption" color="muted">
                    {m.subtitle}
                  </Text>
                ) : null}
              </View>
              {selected ? <Icon name="check" size={22} color="accent" /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const sheets = (
    <Sheet open={sheet !== null} onClose={() => setSheet(null)}>
      {sheet === "appearance" && pick(appearanceModes, colorScheme, setColorScheme, tr("account.appearance"))}
      {sheet === "language" && pick(languageModes, localePref, setLocale, tr("language.title"))}
    </Sheet>
  );

  if (!session)
    return (
      <>
        <Screen scroll header={<ScreenHeader title={tr("account.title")} />} style={{ gap: t.spacing.xl }}>
          <PromoCard icon="account" title={tr("account.signInOrCreate")} body={tr("account.welcomeBody")} action={tr("account.signIn")} onPress={() => router.push("/sign-in")} />
          <List>{preferences}</List>
        </Screen>
        {sheets}
      </>
    );

  return (
    <>
      <Screen scroll header={<ScreenHeader title={tr("account.title")} />} style={{ gap: t.spacing.lg }}>
        {/* Profile card: flat bordered surface, no shadow */}
        <View
          style={{
            borderRadius: t.radius.xl,
            borderWidth: 1,
            borderColor: t.colors.border,
            backgroundColor: t.colors.surface,
            overflow: "hidden",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md, padding: t.spacing.lg }}>
            <Avatar size={52}>
              <Avatar.Fallback>
                <Text variant="heading">{initials(me?.name ?? session.user.name)}</Text>
              </Avatar.Fallback>
            </Avatar>
            <View style={{ flex: 1, minWidth: 0, gap: t.spacing.xxs }}>
              <Text variant="heading" numberOfLines={1}>
                {me?.name ?? session.user.name}
              </Text>
              <Text variant="caption" color="muted" numberOfLines={1}>
                {session.user.name}
                {me ? ` · ${roleLabel(me.role)}` : ""}
              </Text>
              <Text variant="caption" color="muted" numberOfLines={1}>
                {signInContact(session.user)}
              </Text>
            </View>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: t.spacing.sm,
              paddingHorizontal: t.spacing.lg,
              paddingBottom: t.spacing.md,
              flexWrap: "wrap",
            }}
          >
            <Badge
              label={verificationStatusLabel(status)}
              tone={status === "verified" ? "success" : status === "rejected" ? "danger" : "warning"}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("account.editProfile")}
            onPress={() => router.push("/profile")}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: t.spacing.sm,
              minHeight: 48,
              paddingHorizontal: t.spacing.lg,
              borderTopWidth: 1,
              borderTopColor: t.colors.border,
              backgroundColor: pressed ? t.colors.default : "transparent",
            })}
          >
            <Icon name="edit" size={18} color="accent" />
            <Text variant="label" color="link" style={{ flex: 1 }}>
              {tr("account.editProfile")}
            </Text>
            <Icon name="chevron" size={16} color="muted" />
          </Pressable>
        </View>

        <PromoCard icon="tag" title={tr("account.promoSellTitle")} body={tr("account.promoSellBody")} action={tr("account.promoSellAction")} onPress={() => router.push("/inventory/new")} />

        <List>
          <List.Section>
            <List.Section.Content>
              <List.Item onPress={() => router.push("/verification")}>
                <List.Item.Icon>
                  <Icon name="shield" size={20} color="muted" />
                </List.Item.Icon>
                <List.Item.Content>
                  <List.Item.Title>{tr("verification.title")}</List.Item.Title>
                </List.Item.Content>
                <List.Item.Value>{verificationStatusLabel(status)}</List.Item.Value>
                <List.Item.Chevron />
              </List.Item>
              <List.Item onPress={() => router.push("/messages")}>
                <List.Item.Icon>
                  <Icon name="message" size={20} color="muted" />
                </List.Item.Icon>
                <List.Item.Content>
                  <List.Item.Title>{tr("messages.title")}</List.Item.Title>
                </List.Item.Content>
                <List.Item.Chevron />
              </List.Item>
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
            <List.Section.Content>
              <List.Item>
                <List.Item.Icon>
                  <Icon name="lock" size={20} color={privateMode ? "accent" : "muted"} />
                </List.Item.Icon>
                <List.Item.Content>
                  <List.Item.Title>{tr("privacy.modeTitle")}</List.Item.Title>
                  <List.Item.Subtitle>{tr(privateMode ? "privacy.modeOn" : "privacy.modeOff")}</List.Item.Subtitle>
                </List.Item.Content>
                <Switch
                  checked={privateMode}
                  disabled={!activeBusiness || updateProfile.isPending || !roleCan(activeBusiness.role, { business: ["update"] })}
                  onCheckedChange={(on) => (on ? updateProfile.mutate({ privateMode: true }) : setConfirmPublic(true))}
                >
                  <Switch.Track>
                    <Switch.Thumb />
                  </Switch.Track>
                </Switch>
              </List.Item>
            </List.Section.Content>
          </List.Section>
          <List.Section>
            <List.Section.Title>{tr("account.buying")}</List.Section.Title>
            <List.Section.Content>{rows(buying)}</List.Section.Content>
          </List.Section>
          <List.Section>
            <List.Section.Title>{tr("account.selling")}</List.Section.Title>
            <List.Section.Content>
              {rows(selling)}
              <List.Item>
                <List.Item.Icon>
                  <Icon name="store" size={20} color="muted" />
                </List.Item.Icon>
                <List.Item.Content>
                  <List.Item.Title>{tr("account.receiveQuoteRequests")}</List.Item.Title>
                  <List.Item.Subtitle>{tr("account.receiveQuoteRequestsDescription")}</List.Item.Subtitle>
                </List.Item.Content>
                <Switch
                  checked={receivesRequests}
                  disabled={!activeBusiness || updateProfile.isPending}
                  onCheckedChange={(checked) => updateProfile.mutate({ acceptsRequests: checked })}
                >
                  <Switch.Track>
                    <Switch.Thumb />
                  </Switch.Track>
                </Switch>
              </List.Item>
            </List.Section.Content>
          </List.Section>
        </List>

        {updateProfile.error && (
          <Notice tone="destructive" title={tr("account.couldntUpdatePreference")}>
            {updateProfile.error.message}
          </Notice>
        )}

        <List>
          {preferences}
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
      </Screen>

      {sheets}

      <ConfirmDialog
        open={confirmPublic}
        onOpenChange={setConfirmPublic}
        title={tr("privacy.offTitle")}
        description={tr("privacy.offBody")}
        confirmLabel={tr("privacy.offConfirm")}
        tone="danger"
        onConfirm={() => {
          setConfirmPublic(false);
          updateProfile.mutate({ privateMode: false });
        }}
      />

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
    </>
  );
}

/** Orange grain card with a single call to action (profile-settings-v3 "promo"). */
function PromoCard({ icon, title, body, action, onPress }: { icon: IconName; title: string; body: string; action: string; onPress: () => void }) {
  const t = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onPress}>
      {({ pressed }) => (
        <View style={{ borderRadius: 22, overflow: "hidden", backgroundColor: t.colors.accent, padding: t.spacing.lg, gap: t.spacing.md, opacity: pressed ? 0.92 : 1 }}>
          <GrainFill />
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: t.spacing.md }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.28)" }}>
              <Icon name={icon} size={20} tint={PROMO_INK} />
            </View>
            <View style={{ flex: 1, gap: t.spacing.xxs }}>
              <Text variant="heading" style={{ color: PROMO_INK }}>
                {title}
              </Text>
              <Text variant="caption" style={{ color: PROMO_INK, opacity: 0.75 }}>
                {body}
              </Text>
            </View>
          </View>
          <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: t.spacing.xxs, height: 34, paddingHorizontal: t.spacing.md, borderRadius: 17, backgroundColor: PROMO_INK }}>
            <Text variant="label" style={{ color: "#FFFFFF" }}>
              {action}
            </Text>
            <Icon name="chevron" size={14} tint="#FFFFFF" />
          </View>
        </View>
      )}
    </Pressable>
  );
}

const PROMO_INK = "#1F1206";
