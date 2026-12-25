import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Icon, Text, type IconName } from "@/components/ui";
import { ago, conditionLabel, eta, km, num, orderStatusLabel, requestStatusLabel, roleLabel, rupees, qty, urgencyLabel } from "@/lib/format";
import { HiddenParty } from "./hidden-party";
import { SubstituteComparisonRows, substituteWarning } from "./substitutes";
import { isDevanagariLocale, useTranslation, useEffectiveLocale, type TranslationKey } from "@/lib/i18n";
import { fontFamilyForWeight } from "@/theme/fonts";
import type { Order, PartRequest, Quote, StockHit } from "@/lib/types";

/** Big search field. Pass `onPress` to use it as a button that opens the Search tab. */
export function SearchBar(props: { value?: string; onChangeText?: (v: string) => void; onSubmit?: () => void; onPress?: () => void; autoFocus?: boolean }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const devanagari = isDevanagariLocale(useEffectiveLocale());
  const box = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: t.spacing.sm,
    height: 48,
    paddingHorizontal: t.spacing.md,
    borderRadius: t.radius.md,
    backgroundColor: t.colors.fieldBackground,
  };
  if (props.onPress)
    return (
      <Pressable accessibilityRole="search" onPress={props.onPress} style={box}>
        <Icon name="search" color="muted" size={20} />
        <Text color="muted">{tr("shop.searchHint")}</Text>
      </Pressable>
    );
  return (
    <View style={box}>
      <Icon name="search" color="muted" size={20} />
      <TextInput
        style={[t.typography.body, { flex: 1, color: t.colors.fieldForeground, fontFamily: fontFamilyForWeight("400", devanagari) }]}
        placeholder={tr("shop.searchPlaceholder")}
        placeholderTextColor={t.colors.fieldPlaceholder}
        selectionColor={t.colors.accent}
        value={props.value}
        onChangeText={props.onChangeText}
        onSubmitEditing={props.onSubmit}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={props.autoFocus}
      />
      {!!props.value && (
        <Pressable hitSlop={10} accessibilityLabel={tr("shop.searchA11yClear")} onPress={() => props.onChangeText?.("")}>
          <Icon name="close" color="muted" size={18} />
        </Pressable>
      )}
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text variant="heading">{title}</Text>
      {action && (
        <Pressable hitSlop={8} onPress={onAction}>
          <Text variant="label" color="link">
            {action}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function EmptyState({ icon, title, body, action, onAction }: { icon: IconName; title: string; body?: string; action?: string; onAction?: () => void }) {
  const t = useAppTheme();
  return (
    <View style={{ alignItems: "center", gap: t.spacing.sm, paddingVertical: t.spacing["3xl"], paddingHorizontal: t.spacing.xl }}>
      {/* Same icon disc as SignInPrompt so every empty screen reads as one system. */}
      <View style={{ width: 72, height: 72, borderRadius: t.radius.full, backgroundColor: t.colors.default, alignItems: "center", justifyContent: "center", marginBottom: t.spacing.xs }}>
        <Icon name={icon} size={32} color="accent" />
      </View>
      <Text variant="heading" style={{ textAlign: "center" }}>
        {title}
      </Text>
      {body && (
        <Text color="muted" style={{ textAlign: "center" }}>
          {body}
        </Text>
      )}
      {action && <Button title={action} onPress={onAction} style={{ marginTop: t.spacing.sm }} />}
    </View>
  );
}

/** Centered spinner; pass `label` so longer fetches (semantic search) explain themselves. */
export function Loading({ label }: { label?: TranslationKey }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <View style={{ alignItems: "center", padding: t.spacing["2xl"], gap: t.spacing.sm }}>
      <ActivityIndicator color={t.colors.accent} />
      {label ? <Text color="muted">{tr(label)}</Text> : null}
    </View>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const tr = useTranslation();
  return (
    <Card>
      <Text color="danger">{error instanceof Error ? error.message : tr("common.somethingWentWrong")}</Text>
      {onRetry && <Button title={tr("common.tryAgain")} size="sm" variant="secondary" onPress={onRetry} />}
    </Card>
  );
}

function Row({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card>{children}</Card>
    </Pressable>
  );
}

function Meta({ items }: { items: (string | false | null | undefined)[] }) {
  return (
    <Text variant="caption" color="muted" numberOfLines={1}>
      {items.filter(Boolean).join("  ·  ")}
    </Text>
  );
}

/** Product-style card for a stock listing. */
export function StockCard({ hit, onPress }: { hit: StockHit; onPress?: () => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const rating = Number(hit.sellerRating ?? 0);
  return (
    <Row onPress={onPress}>
      <View style={{ flexDirection: "row", gap: t.spacing.md }}>
        <View style={{ width: 56, height: 56, borderRadius: t.radius.md, backgroundColor: t.colors.default, alignItems: "center", justifyContent: "center" }}>
          <Icon name="box" color="muted" />
        </View>
        <View style={{ flex: 1, gap: t.spacing.xxs }}>
          <Text variant="label" numberOfLines={2}>
            {hit.title}
          </Text>
          <Meta items={[hit.partNumber, conditionLabel(hit.condition)]} />
          <Text variant="heading">{rupees(hit.unitPricePaise)}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
        <Icon name="store" size={14} color="muted" />
        <Text variant="caption" color="muted" style={{ flex: 1 }} numberOfLines={1}>
          {hit.sellerName} · {km(hit.distanceKm)}
          {hit.sellerRatingCount > 0 ? ` · ★ ${rating.toFixed(1)}` : ""}
        </Text>
        {hit.offersDelivery && <Badge label={tr("shop.delivers")} />}
      </View>
    </Row>
  );
}

const urgencyTone = { line_down: "danger", urgent: "warning", planned: "default" } as const;
const requestStatusTone: Record<string, "default" | "accent" | "success" | "warning" | "danger"> = {
  open: "default",
  quoted: "accent",
  ordered: "success",
  fulfilled: "success",
  cancelled: "danger",
  expired: "default",
};

export function RequestRow({ r, onPress }: { r: PartRequest; onPress?: () => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <Row onPress={onPress}>
      <View style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "center" }}>
        <Badge label={urgencyLabel(r.urgency)} tone={urgencyTone[r.urgency]} />
        <Badge label={r.status === "quoted" ? tr(r.quotesCount === 1 ? "shop.offersCount_one" : "shop.offersCount_other", { count: num(r.quotesCount) }) : requestStatusLabel(r.status)} tone={requestStatusTone[r.status] ?? "default"} />
        <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
          {ago(r.createdAt)}
        </Text>
      </View>
      <Text variant="label" numberOfLines={2}>
        {r.title}
      </Text>
      <Meta items={[qty(r.quantity, r.unit), r.rawPartNumber, r.brandText, r.code]} />
    </Row>
  );
}

export const orderTone = (s: string) =>
  s === "completed" || s === "delivered" ? "success" : s === "cancelled" || s === "disputed" ? "danger" : s === "placed" ? "warning" : "accent";

export function OrderRow({ o, onPress }: { o: Order; onPress?: () => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const other = o.side === "buyer" ? o.sellerSnapshot : o.buyerSnapshot;
  const unnamed = o.side === "buyer" && !!o.sellerHidden;
  return (
    <Row onPress={onPress}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
        <Badge label={orderStatusLabel(o.status)} tone={orderTone(o.status)} />
        <Badge label={o.side === "buyer" ? tr("shop.bought") : tr("shop.sold")} />
        <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
          {ago(o.createdAt)}
        </Text>
      </View>
      <Text variant="label" numberOfLines={2}>
        {num(o.quantity)} × {o.partSnapshot.description}
      </Text>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Meta items={[unnamed ? `${tr("privacy.seller")} (${tr("privacy.nameHidden")})` : (other.tradeName ?? other.legalName), o.code]} />
        <Text variant="label">{rupees(o.totalPaise)}</Text>
      </View>
    </Row>
  );
}

export function QuoteCard({
  q,
  best,
  onAccept,
  accepting,
  onReject,
  rejecting,
  onMessage,
  messaging,
  onApproveSubstitute,
  approvingSubstitute,
  canApproveSubstitute,
}: {
  q: Quote;
  best?: boolean;
  onAccept?: () => void;
  accepting?: boolean;
  onReject?: () => void;
  rejecting?: boolean;
  onMessage?: () => void;
  messaging?: boolean;
  /** V4: open the technician approval dialog for a substitute quote. */
  onApproveSubstitute?: () => void;
  approvingSubstitute?: boolean;
  canApproveSubstitute?: boolean;
}) {
  const t = useAppTheme();
  const tr = useTranslation();
  const needsApproval = !!q.requiresApproval && !q.substituteApprovedAt;
  const checkWarning = q.substituteCheck ? substituteWarning(q.substituteCheck, tr) : null;
  return (
    <Card style={best ? { borderWidth: 1.5, borderColor: t.colors.accent } : undefined}>
      <View style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "center" }}>
        {best && <Badge label={tr("shop.fastest")} tone="accent" />}
        {q.isEquivalent && <Badge label={tr("shop.equivalentPart")} tone="warning" />}
        {q.distanceKm != null && (
          <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
            {tr("shop.away", { distance: km(q.distanceKm) })}
          </Text>
        )}
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
        <View style={{ flex: 1, gap: t.spacing.xxs }}>
          <Text variant="label" numberOfLines={2}>
            {q.partDescription}
          </Text>
          {q.seller?.hidden && <HiddenParty side="seller" verified={q.seller.verificationStatus === "verified"} />}
          <Meta items={[q.seller?.hidden ? null : q.seller?.name, conditionLabel(q.condition), q.warrantyDays ? tr("shop.warrantyDays", { count: num(q.warrantyDays) }) : null]} />
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text variant="heading">{rupees(q.unitPricePaise)}</Text>
          <Text variant="caption" color="muted">
            {tr("shop.perUnitPlusGst")}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.xs }}>
        <Icon name={q.fulfilmentMode === "pickup" ? "store" : "truck"} size={16} color="muted" />
        <Text variant="caption" color="muted" style={{ flex: 1 }}>
          {q.fulfilmentMode === "pickup" ? tr("shop.pickupInEta", { eta: eta(q.etaMinutes) }) : tr("shop.deliveryInEta", { eta: eta(q.etaMinutes) })}
        </Text>
      </View>
      {!!q.requiresApproval && q.status === "submitted" && (
        <View
          style={{
            gap: t.spacing.xs,
            padding: t.spacing.sm,
            borderRadius: t.radius.md,
            borderWidth: 1,
            borderColor: t.colors.warning,
            backgroundColor: t.colors.default,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            <Icon name="warning" size={16} color="warning" />
            <Text variant="label" style={{ flex: 1, fontWeight: "600" }}>
              {tr("substitutes.technicianRequired")}
            </Text>
          </View>
          {q.substituteCheck?.comparison ? <SubstituteComparisonRows comparison={q.substituteCheck.comparison} /> : null}
          {q.substituteApprovedAt ? (
            <View style={{ gap: t.spacing.xxs }}>
              <Text variant="caption" color="successForeground" style={{ fontWeight: "600" }}>
                {tr("substitutes.approvedBy", {
                  name: q.substituteApprovedByName ?? "",
                  role: roleLabel(q.substituteApproverRole ?? ""),
                  ago: ago(q.substituteApprovedAt),
                })}
              </Text>
              {q.substituteApprovalNote ? (
                <Text variant="caption" color="muted">
                  {q.substituteApprovalNote}
                </Text>
              ) : null}
            </View>
          ) : (
            <>
              {checkWarning ? (
                <Text variant="caption" color="warningForeground" style={{ fontWeight: "600" }}>
                  {checkWarning}
                </Text>
              ) : null}
              <Text variant="caption" color="muted">
                {tr("substitutes.quoteWarning")}
              </Text>
              {onApproveSubstitute && canApproveSubstitute ? (
                <Button title={tr("substitutes.approveButton")} variant="secondary" size="sm" loading={approvingSubstitute} onPress={onApproveSubstitute} />
              ) : (
                <Text variant="caption" color="muted">
                  {tr("substitutes.onlyTechnician")}
                </Text>
              )}
            </>
          )}
        </View>
      )}
      {q.status === "submitted" && (onAccept || onReject) && (
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          {onReject && <Button title={tr("shop.decline")} variant="secondary" loading={rejecting} onPress={onReject} style={{ flex: onAccept ? 0 : 1 }} />}
          {onAccept && (
            <Button
              title={needsApproval ? tr("substitutes.approveFirst") : tr("shop.acceptLine", { quantity: num(q.quantity), total: rupees(q.unitPricePaise * q.quantity) })}
              disabled={needsApproval}
              loading={accepting}
              onPress={onAccept}
              style={{ flex: 1 }}
            />
          )}
        </View>
      )}
      {onMessage && <Button title={tr("messages.messageSeller")} variant="ghost" size="sm" loading={messaging} onPress={onMessage} style={{ alignSelf: "flex-start" }} />}
      {q.status !== "submitted" && <Badge label={q.status === "accepted" ? tr("shop.quoteStatusAccepted") : q.status === "rejected" ? tr("shop.quoteStatusRejected") : q.status === "withdrawn" ? tr("shop.quoteStatusWithdrawn") : q.status === "expired" ? tr("shop.quoteStatusExpired") : q.status} tone={q.status === "accepted" ? "success" : "default"} />}
    </Card>
  );
}
