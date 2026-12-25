import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, ConfirmDialog, Icon, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, QuoteCard } from "@/components/shop";
import { SubstituteComparisonRows, SubstituteFinderCard, substituteWarning } from "@/components/shop/substitutes";
import { HiddenParty } from "@/components/shop/hidden-party";
import { MediaGallery } from "@/components/media/attachments";
import {
  useAcceptQuote,
  useApproveSubstitute,
  useCancelRequest,
  useDeclineRequest,
  useRejectQuote,
  useRequest,
  useStartThread,
  useWidenRequest,
  useWithdrawQuote,
  type DeclineReason,
  type RequestDetail as RequestDetailData,
} from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { roleCan } from "@/lib/permissions";
import { ago, conditionLabel, km, label, num, requestStatusLabel, rupees, sellerTypeLabel, shortDate, qty, urgencyLabel } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import type { PartRequest, Quote, RequestRouting } from "@/lib/types";

const cancelReasons = [
  ["found_elsewhere", "requestDetail.reasonFoundElsewhere"],
  ["repaired_in_house", "requestDetail.reasonRepairedInHouse"],
  ["no_longer_needed", "requestDetail.reasonNoLongerNeeded"],
  ["wrong_details", "requestDetail.reasonWrongDetails"],
  ["other", "requestDetail.reasonOther"],
] as const;

type CancelReason = (typeof cancelReasons)[number][0];

/** Request detail: buyer view (offers + management) or supplier view (redacted + quote CTA). */
export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRequest(id);

  if (q.isPending)
    return (
      <Screen style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  if (q.error)
    return (
      <Screen>
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );

  if (q.data.view === "supplier") {
    return <SupplierRequestDetail data={q.data} id={id} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />;
  }
  return <BuyerRequestDetail id={id} r={q.data.request} quotes={q.data.quotes} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />;
}

/** Buyer view of a request: offers sorted by fastest, one tap to accept. */
function BuyerRequestDetail({
  id,
  r,
  quotes,
  refreshing,
  onRefresh,
}: {
  id: string;
  r: PartRequest;
  quotes: Quote[];
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useAppTheme();
  const tr = useTranslation();
  const accept = useAcceptQuote(id);
  const reject = useRejectQuote(id);
  const approveSubstitute = useApproveSubstitute(id);
  const widen = useWidenRequest(id);
  const cancel = useCancelRequest(id);
  const startThread = useStartThread();
  const viewer = useViewer();
  const canApproveSubstitute = roleCan(viewer.business?.role, { purchase: ["approve_substitute"] });
  const canAcceptQuote = roleCan(viewer.business?.role, { purchase: ["accept_quote"] });
  const canRejectQuote = roleCan(viewer.business?.role, { purchase: ["reject_quote"] });
  const [code, setCode] = useState<{ code: string; orderId: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [pendingReject, setPendingReject] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [pendingApprove, setPendingApprove] = useState<string | null>(null);
  const [approveNote, setApproveNote] = useState("");
  const [widenOpen, setWidenOpen] = useState(false);
  const [widenRadius, setWidenRadius] = useState<number | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<CancelReason>("found_elsewhere");

  const open = r.status === "open" || r.status === "quoted";
  const currentRadius = r.searchRadiusKm ?? 25;
  const widenOptions = [currentRadius + 10, currentRadius + 25, 60, 100, 150, 250]
    .map((v) => Math.min(300, Math.round(v)))
    .filter((v, i, arr) => v > currentRadius && arr.indexOf(v) === i)
    .slice(0, 5);
  const chosenRadius = widenRadius ?? widenOptions[0] ?? null;
  const pendingQuote = quotes.find((x) => x.id === pending);
  const approvingQuote = quotes.find((x) => x.id === pendingApprove);
  const approvalWarning = approvingQuote?.substituteCheck ? substituteWarning(approvingQuote.substituteCheck, tr) : null;

  async function confirmApproveSubstitute() {
    if (!pendingApprove) return;
    try {
      await approveSubstitute.mutateAsync({ quoteId: pendingApprove, note: approveNote.trim() || undefined });
      setPendingApprove(null);
      setApproveNote("");
    } catch {
      // Shown in the dialog via approveSubstitute.error
    }
  }

  async function confirmAccept() {
    if (!pending) return;
    try {
      const res = await accept.mutateAsync(pending);
      setCode({ code: res.handoverCode, orderId: res.order.id });
      setPending(null);
    } catch {
      // Shown in the dialog via accept.error
    }
  }

  async function confirmReject() {
    if (!pendingReject) return;
    try {
      await reject.mutateAsync({ quoteId: pendingReject, reason: rejectReason.trim() || undefined });
      setPendingReject(null);
      setRejectReason("");
    } catch {
      // Shown in the dialog via reject.error
    }
  }

  async function confirmWiden() {
    if (!chosenRadius) return;
    try {
      await widen.mutateAsync(chosenRadius);
      setWidenOpen(false);
      setWidenRadius(null);
    } catch {
      // Shown in the dialog via widen.error
    }
  }

  async function confirmCancel() {
    try {
      await cancel.mutateAsync(cancelReason);
      setCancelOpen(false);
    } catch {
      // Shown in the dialog via cancel.error
    }
  }

  async function messageSeller(quoteId: string) {
    try {
      const th = await startThread.mutateAsync({ requestId: id, quoteId });
      router.push(`/messages/${th.id}`);
    } catch {
      // Shown as a Notice under the offers
    }
  }

  return (
    <Screen
      scroll
      header={<ScreenHeader title={tr("requestDetail.title")} />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.accent} />}
    >
      {code && (
        <Card>
          <Notice tone="success" title={tr("requestDetail.orderPlaced")}>
            {tr("requestDetail.orderPlacedBody")}
          </Notice>
          <Text variant="display" style={{ letterSpacing: 6, textAlign: "center" }} selectable>
            {code.code}
          </Text>
          <Text color="link" variant="label" onPress={() => router.push(`/orders/${code.orderId}`)}>
            {tr("requestDetail.viewOrder")}
          </Text>
        </Card>
      )}

      <View style={{ gap: t.spacing.xs }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Badge label={urgencyLabel(r.urgency)} tone={r.urgency === "line_down" ? "danger" : r.urgency === "urgent" ? "warning" : "default"} />
          <Badge label={requestStatusLabel(r.status)} />
        </View>
        <Text variant="title">{r.title}</Text>
        <Text color="muted">{[qty(r.quantity, r.unit), r.rawPartNumber, r.brandText ?? r.brandName].filter(Boolean).join(" · ")}</Text>
        <Text variant="caption" color="muted">
          {tr("requestDetail.postedLine", { code: r.code, ago: ago(r.createdAt), radius: num(currentRadius) })}
        </Text>
        {open && (r.recipientsCount ?? 0) > 0 ? (
          <Text variant="caption" color="muted">
            {tr((r.recipientsCount ?? 0) === 1 ? "requestDetail.waveLine_one" : "requestDetail.waveLine_other", { count: num(r.recipientsCount ?? 0) })}
          </Text>
        ) : null}
        {/* Always shown, match or not: whether a private factory has the part is its secret. */}
        {open ? (
          <View style={{ flexDirection: "row", gap: t.spacing.xs, alignItems: "flex-start" }}>
            <Icon name="lock" size={14} color="accent" />
            <Text variant="caption" color="muted" style={{ flex: 1 }}>
              {tr("privacy.asking")}
            </Text>
          </View>
        ) : null}
        {r.neededBy ? (
          <Text variant="caption" color="muted">
            {tr("requestDetail.neededBy", { date: shortDate(r.neededBy) })}
          </Text>
        ) : null}
        {!!r.acceptableConditions?.length && (
          <Text variant="caption" color="muted">
            {tr("requestDetail.acceptsLine", { conditions: r.acceptableConditions.map((c) => conditionLabel(c)).join(", ") })}
          </Text>
        )}
        {!!r.description && <Text>{r.description}</Text>}
        {r.status === "cancelled" && !!r.closedReason ? (
          <Text variant="caption" color="danger">
            {tr("requestDetail.cancelledLine", { reason: cancelReasons.find(([k]) => k === r.closedReason) ? tr(cancelReasons.find(([k]) => k === r.closedReason)![1] as TranslationKey) : r.closedReason.replace(/_/g, " ") })}
          </Text>
        ) : null}
      </View>

      <MediaGallery media={r.media} />

      {open && <SubstituteFinderCard requestId={id} />}

      {open && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Button title={tr("requestDetail.editRequest")} variant="secondary" size="sm" onPress={() => router.push({ pathname: "/requests/edit", params: { id: r.id } })} />
          {widenOptions.length > 0 && (
            <Button
              title={tr("requestDetail.widenSearch")}
              variant="secondary"
              size="sm"
              onPress={() => {
                widen.reset();
                setWidenRadius(widenOptions[0] ?? null);
                setWidenOpen(true);
              }}
            />
          )}
          <Button
            title={tr("requestDetail.cancelRequest")}
            variant="secondary"
            size="sm"
            onPress={() => {
              cancel.reset();
              setCancelReason("found_elsewhere");
              setCancelOpen(true);
            }}
          />
        </View>
      )}

      <Text variant="heading">{tr("requestDetail.offersCount", { count: num(quotes.length) })}</Text>
      {quotes.length === 0 ? (
        <EmptyState icon="bell" title={open ? tr("requestDetail.waitingForOffers") : tr("requestDetail.noOffers")} body={open ? tr("requestDetail.waitingBody") : undefined} />
      ) : (
        quotes.map((qt, i) => (
          <QuoteCard
            key={qt.id}
            q={qt}
            best={i === 0 && quotes.length > 1}
            accepting={accept.isPending && accept.variables === qt.id}
            onAccept={open && canAcceptQuote ? () => (accept.reset(), setPending(qt.id)) : undefined}
            rejecting={reject.isPending && reject.variables?.quoteId === qt.id}
            onMessage={() => void messageSeller(qt.id)}
            messaging={startThread.isPending}
            onReject={
              open && canRejectQuote
                ? () => {
                    reject.reset();
                    setRejectReason("");
                    setPendingReject(qt.id);
                  }
                : undefined
            }
            onApproveSubstitute={
              open
                ? () => {
                    approveSubstitute.reset();
                    setApproveNote("");
                    setPendingApprove(qt.id);
                  }
                : undefined
            }
            approvingSubstitute={approveSubstitute.isPending && approveSubstitute.variables?.quoteId === qt.id}
            canApproveSubstitute={canApproveSubstitute}
          />
        ))
      )}

      {startThread.error ? (
        <Notice tone="destructive" title={tr("messages.couldntOpen")}>
          {startThread.error.message}
        </Notice>
      ) : null}

      <ConfirmDialog
        open={!!pendingReject}
        onOpenChange={(o) => {
          if (!o) setPendingReject(null);
        }}
        title={tr("requestDetail.declineOfferTitle")}
        description={tr("requestDetail.declineOfferDescription")}
        confirmLabel={tr("requestDetail.declineOffer")}
        tone="danger"
        loading={reject.isPending}
        onConfirm={() => void confirmReject()}
      >
        <Input label={tr("requestDetail.reasonOptional")} value={rejectReason} onChangeText={setRejectReason} placeholder={tr("requestDetail.declineReasonPlaceholder")} />
        {reject.error ? <Notice tone="destructive" title={tr("requestDetail.couldntDeclineOffer")}>{reject.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!pendingApprove}
        onOpenChange={(o) => {
          if (!o) setPendingApprove(null);
        }}
        title={tr("substitutes.approveDialogTitle")}
        description={
          approvingQuote
            ? tr("substitutes.approveDialogDescription", { part: approvingQuote.partNumber ?? approvingQuote.partDescription })
            : undefined
        }
        confirmLabel={tr("substitutes.approveButton")}
        loading={approveSubstitute.isPending}
        onConfirm={() => void confirmApproveSubstitute()}
      >
        <View style={{ gap: t.spacing.sm }}>
          <Notice tone="warning" title={tr("substitutes.warningTitle")}>
            {approvalWarning ?? tr("substitutes.approveDialogWarning")}
          </Notice>
          {approvingQuote?.substituteCheck?.comparison ? (
            <SubstituteComparisonRows comparison={approvingQuote.substituteCheck.comparison} />
          ) : null}
          <Input
            label={tr("substitutes.approveNote")}
            value={approveNote}
            onChangeText={setApproveNote}
            placeholder={tr("substitutes.approveNotePlaceholder")}
          />
          {approveSubstitute.error ? (
            <Notice tone="destructive" title={tr("substitutes.couldntApprove")}>
              {approveSubstitute.error.message}
            </Notice>
          ) : null}
        </View>
      </ConfirmDialog>

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title={tr("requestDetail.acceptOfferTitle")}
        description={!pendingQuote ? undefined : pendingQuote.seller?.hidden ? tr("privacy.acceptBody", { quantity: qty(pendingQuote.quantity, r.unit) }) : tr("requestDetail.acceptOfferDescription", { quantity: num(pendingQuote.quantity), seller: pendingQuote.seller?.name ?? tr("requestDetail.thisSeller") })}
        confirmLabel={tr("requestDetail.acceptAndOrder")}
        loading={accept.isPending}
        onConfirm={confirmAccept}
      >
        {accept.error ? <Notice tone="destructive" title={tr("requestDetail.couldntAccept")}>{accept.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={widenOpen}
        onOpenChange={(o) => {
          if (!o) setWidenOpen(false);
        }}
        title={tr("requestDetail.widenTitle")}
        description={tr("requestDetail.widenDescription", { radius: num(currentRadius) })}
        confirmLabel={chosenRadius ? tr("requestDetail.searchKm", { radius: num(chosenRadius) }) : tr("requestDetail.widen")}
        loading={widen.isPending}
        onConfirm={() => void confirmWiden()}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {widenOptions.map((kmValue) => (
            <Chip key={kmValue} label={tr("format.kilometers", { count: num(kmValue) })} selected={chosenRadius === kmValue} onPress={() => setWidenRadius(kmValue)} />
          ))}
        </View>
        {widen.error ? <Notice tone="destructive" title={tr("requestDetail.couldntWidenSearch")}>{widen.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={(o) => {
          if (!o) setCancelOpen(false);
        }}
        title={tr("requestDetail.cancelTitle")}
        description={tr("requestDetail.cancelDescription")}
        confirmLabel={tr("requestDetail.cancelRequestConfirm")}
        cancelLabel={tr("requestDetail.keepIt")}
        tone="danger"
        loading={cancel.isPending}
        onConfirm={() => void confirmCancel()}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {cancelReasons.map(([value, text]) => (
            <Chip key={value} label={tr(text as TranslationKey)} selected={cancelReason === value} onPress={() => setCancelReason(value)} />
          ))}
        </View>
        {cancel.error ? <Notice tone="destructive" title={tr("requestDetail.couldntCancel")}>{cancel.error.message}</Notice> : null}
      </ConfirmDialog>
    </Screen>
  );
}

/** Supplier view of a request: redacted buyer, quote CTA, decline. */
function SupplierRequestDetail({
  data,
  id,
  refreshing,
  onRefresh,
}: {
  data: Extract<RequestDetailData, { view: "supplier" }>;
  id: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useAppTheme();
  const tr = useTranslation();
  const decline = useDeclineRequest(id);
  const withdraw = useWithdrawQuote();
  const startThread = useStartThread();
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState<DeclineReason>("not_in_stock");
  const [withdrawOpen, setWithdrawOpen] = useState(false);

  const r = data.request;
  const buyer = data.buyer;
  const routing: RequestRouting | null = data.routing;
  const myQuote: Quote | null = data.myQuote;
  const liveQuote = myQuote?.status === "submitted" ? myQuote : null;
  const open = r.status === "open" || r.status === "quoted";
  const declined = !!routing?.declinedAt || !!r.declinedAt;
  const closed = !open;

  async function confirmDecline() {
    try {
      await decline.mutateAsync(declineReason);
      setDeclineOpen(false);
      router.replace("/incoming");
    } catch {
      // Shown in dialog.
    }
  }

  async function confirmWithdraw() {
    if (!liveQuote) return;
    try {
      await withdraw.mutateAsync({ quoteId: liveQuote.id, requestId: id });
      setWithdrawOpen(false);
    } catch {
      // Shown in dialog.
    }
  }

  async function messageBuyer() {
    try {
      const th = await startThread.mutateAsync({ requestId: id });
      router.push(`/messages/${th.id}`);
    } catch {
      // Shown in the buyer card.
    }
  }

  return (
    <Screen
      scroll
      header={<ScreenHeader title={tr("requestDetail.title")} />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.accent} />}
    >
      <View style={{ gap: t.spacing.xs }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.spacing.sm }}>
          <Badge label={urgencyLabel(r.urgency)} tone={r.urgency === "line_down" ? "danger" : r.urgency === "urgent" ? "warning" : "default"} />
          <Badge label={requestStatusLabel(r.status)} tone={open ? "accent" : "default"} />
          {r.distanceKm != null && (
            <Text variant="caption" color="muted">
              {tr("requestDetail.away", { distance: km(r.distanceKm) })}
            </Text>
          )}
          {r.buyerHidden && r.inDeliveryArea != null && (
            <Text variant="caption" color="muted">
              {tr(r.inDeliveryArea ? "privacy.inArea" : "privacy.outOfArea")}
            </Text>
          )}
        </View>
        <Text variant="title">{r.title}</Text>
        <Text color="muted">{[qty(r.quantity, r.unit), r.rawPartNumber, r.brandText ?? r.brandName].filter(Boolean).join(" · ")}</Text>
        <Text variant="caption" color="muted">
          {tr("requestDetail.postedLineSupplier", { code: r.code, ago: ago(r.createdAt) })}
        </Text>
        {!!r.description && <Text>{r.description}</Text>}
      </View>

      <MediaGallery media={r.media} />

      {buyer && (
        <Card>
          <Text variant="caption" color="muted">
            {tr("requestDetail.buyer")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            {buyer.hidden ? (
              <View style={{ flex: 1 }}>
                <HiddenParty side="buyer" />
              </View>
            ) : (
              <Text variant="heading" style={{ flex: 1 }}>
                {buyer.name}
              </Text>
            )}
            <Badge label={buyer.verificationStatus === "verified" ? tr("requestDetail.verified") : tr("requestDetail.unverified")} tone={buyer.verificationStatus === "verified" ? "success" : "warning"} />
          </View>
          <Text color="muted" numberOfLines={buyer.hidden ? undefined : 2}>
            {buyer.hidden ? tr("privacy.buyerCard") : [buyer.businessType ? sellerTypeLabel(buyer.businessType) : null, buyer.city, buyer.state].filter(Boolean).join(" · ")}
          </Text>
          {buyer.rating && buyer.rating.count > 0 && (
            <Text variant="caption" color="muted">
              {tr(buyer.rating.count === 1 ? "requestDetail.reviewsLine_one" : "requestDetail.reviewsLine_other", { rating: buyer.rating.avg.toFixed(1), count: num(buyer.rating.count), orders: num(buyer.ordersCompleted ?? 0) })}
            </Text>
          )}
          <Text variant="caption" color="muted">
            {tr("requestDetail.budgetLocationPrivate")}
          </Text>
          <Button title={tr("messages.messageBuyer")} variant="secondary" size="sm" loading={startThread.isPending} onPress={() => void messageBuyer()} style={{ alignSelf: "flex-start" }} />
          {startThread.error ? (
            <Notice tone="destructive" title={tr("messages.couldntOpen")}>
              {startThread.error.message}
            </Notice>
          ) : null}
        </Card>
      )}

      <Card>
        <Text variant="label">{tr("requestDetail.whatBuyerAccepts")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {(r.acceptableConditions ?? []).map((c) => (
            <Badge key={c} label={conditionLabel(c)} />
          ))}
        </View>
        <Text color="muted">
          {r.acceptEquivalents === false ? tr("requestDetail.exactPartOnly") : tr("requestDetail.equivalentPartOk")} ·{" "}
          {r.deliveryPreference === "pickup" ? tr("requestDetail.pickupOnly") : r.deliveryPreference === "delivery" ? tr("requestDetail.needsDelivery") : tr("requestDetail.pickupOrDelivery")}
        </Text>
        {r.machineInfo ? <Text color="muted">{tr("requestDetail.machineLine", { info: r.machineInfo })}</Text> : null}
        {r.neededBy ? (
          <Text variant="caption" color="muted">
            {tr("requestDetail.neededBy", { date: shortDate(r.neededBy) })}
          </Text>
        ) : null}
        <Text variant="caption" color="muted">
          {closed ? tr("requestDetail.closedStatus", { status: requestStatusLabel(r.status) }) : tr("requestDetail.expires", { date: shortDate(r.expiresAt) })}
        </Text>
      </Card>

      {liveQuote && (
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="heading">{tr("requestDetail.yourOffer")}</Text>
          <QuoteCard q={liveQuote} />
          <Text variant="caption" color="muted">
            {liveQuote.createdAt ? tr("requestDetail.offerSentLine", { ago: ago(liveQuote.createdAt) }) : ""}
            {tr(liveQuote.sellerHidden ? "privacy.offerSent" : "requestDetail.offerSentNote")}
          </Text>
          {open && (
            <Button
              title={tr("requestDetail.withdrawOffer")}
              variant="secondary"
              onPress={() => {
                withdraw.reset();
                setWithdrawOpen(true);
              }}
            />
          )}
        </View>
      )}

      {!liveQuote && myQuote && (
        <Notice
          tone={myQuote.status === "accepted" ? "success" : myQuote.status === "rejected" ? "warning" : "default"}
          title={
            myQuote.status === "rejected"
              ? tr("requestDetail.buyerDidntAccept")
              : myQuote.status === "withdrawn"
                ? tr("requestDetail.youWithdrewOffer")
                : tr("requestDetail.offerStatusLine", { status: myQuote.status === "accepted" ? tr("shop.quoteStatusAccepted") : myQuote.status === "rejected" ? tr("shop.quoteStatusRejected") : myQuote.status === "withdrawn" ? tr("shop.quoteStatusWithdrawn") : myQuote.status === "expired" ? tr("shop.quoteStatusExpired") : label(myQuote.status) })
          }
        >
          {myQuote.rejectionReason || (myQuote.status === "withdrawn" ? tr("requestDetail.sendFreshOffer") : tr("requestDetail.sendAnotherOffer"))}
        </Notice>
      )}

      {declined && (
        <Notice tone="warning" title={tr("requestDetail.youDeclined")}>
          {tr("requestDetail.youDeclinedBody", { reason: routing?.declineReason === "not_in_stock" ? tr("requestDetail.declineNotInStock") : routing?.declineReason === "dont_deal_in_this" ? tr("requestDetail.declineDontDeal") : routing?.declineReason === "too_far" ? tr("requestDetail.declineTooFar") : routing?.declineReason === "other" ? tr("requestDetail.declineOther") : label(routing?.declineReason ?? "other") })}
        </Notice>
      )}

      {!liveQuote && open && !declined && (
        <Card style={{ gap: t.spacing.md }}>
          <View style={{ gap: t.spacing.xxs }}>
            <Text variant="heading">{tr("requestDetail.haveThisPart")}</Text>
            <Text color="muted">{tr("requestDetail.haveThisPartBody")}</Text>
          </View>
          <Button title={tr("requestDetail.sendAQuote")} size="lg" onPress={() => router.push(`/quote/${id}`)} />
          {routing && (
            <Button
              title={tr("requestDetail.dontHaveIt")}
              variant="secondary"
              onPress={() => {
                decline.reset();
                setDeclineReason("not_in_stock");
                setDeclineOpen(true);
              }}
            />
          )}
        </Card>
      )}

      {closed && !liveQuote && !declined && (
        <Notice tone="warning" title={tr("requestDetail.requestClosedTitle")}>
          {tr("requestDetail.requestClosedBody")}
        </Notice>
      )}

      <ConfirmDialog
        open={withdrawOpen}
        onOpenChange={(o) => {
          if (!o) setWithdrawOpen(false);
        }}
        title={tr("requestDetail.withdrawTitle")}
        description={liveQuote ? tr("requestDetail.withdrawDescription", { price: rupees(liveQuote.unitPricePaise), part: liveQuote.partDescription }) : undefined}
        confirmLabel={tr("requestDetail.withdraw")}
        tone="danger"
        loading={withdraw.isPending}
        onConfirm={() => void confirmWithdraw()}
      >
        {withdraw.error ? <Notice tone="destructive" title={tr("requestDetail.couldntWithdraw")}>{withdraw.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={declineOpen}
        onOpenChange={(o) => {
          if (!o) setDeclineOpen(false);
        }}
        title={tr("requestDetail.declineRequestTitle")}
        description={tr("requestDetail.declineRequestDescription")}
        confirmLabel={tr("requestDetail.decline")}
        loading={decline.isPending}
        onConfirm={() => void confirmDecline()}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {(
            [
              ["not_in_stock", "requestDetail.declineNotInStock"],
              ["dont_deal_in_this", "requestDetail.declineDontDeal"],
              ["too_far", "requestDetail.declineTooFar"],
              ["other", "requestDetail.declineOther"],
            ] as const
          ).map(([value, text]) => (
            <Chip key={value} label={tr(text as TranslationKey)} selected={declineReason === value} onPress={() => setDeclineReason(value)} />
          ))}
        </View>
        {decline.error ? <Notice tone="destructive" title={tr("requestDetail.couldntDecline")}>{decline.error.message}</Notice> : null}
      </ConfirmDialog>
    </Screen>
  );
}
