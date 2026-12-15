import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, ConfirmDialog, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, QuoteCard } from "@/components/shop";
import { MediaGallery } from "@/components/media/attachments";
import {
  useAcceptQuote,
  useCancelRequest,
  useDeclineRequest,
  useRejectQuote,
  useRequest,
  useWidenRequest,
  useWithdrawQuote,
  type DeclineReason,
  type RequestDetail as RequestDetailData,
} from "@/lib/queries";
import { ago, conditionLabels, km, label, rupees, urgencyLabels } from "@/lib/format";
import type { PartRequest, Quote, RequestRouting } from "@/lib/types";

const cancelReasons = [
  ["found_elsewhere", "Found elsewhere"],
  ["repaired_in_house", "Repaired in-house"],
  ["no_longer_needed", "No longer needed"],
  ["wrong_details", "Wrong details"],
  ["other", "Other"],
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
  const accept = useAcceptQuote(id);
  const reject = useRejectQuote(id);
  const widen = useWidenRequest(id);
  const cancel = useCancelRequest(id);
  const [code, setCode] = useState<{ code: string; orderId: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [pendingReject, setPendingReject] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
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

  return (
    <Screen
      scroll
      header={<ScreenHeader title="Request" />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.accent} />}
    >
      {code && (
        <Card>
          <Notice tone="success" title="Order placed">
            Show this code to the seller when you get the part. It is shown only once, so note it down.
          </Notice>
          <Text variant="display" style={{ letterSpacing: 6, textAlign: "center" }} selectable>
            {code.code}
          </Text>
          <Text color="link" variant="label" onPress={() => router.push(`/orders/${code.orderId}`)}>
            View order →
          </Text>
        </Card>
      )}

      <View style={{ gap: t.spacing.xs }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Badge label={urgencyLabels[r.urgency]} tone={r.urgency === "line_down" ? "danger" : r.urgency === "urgent" ? "warning" : "default"} />
          <Badge label={r.status} />
        </View>
        <Text variant="title">{r.title}</Text>
        <Text color="muted">{[`${r.quantity} ${r.unit}`, r.rawPartNumber, r.brandText ?? r.brandName].filter(Boolean).join(" · ")}</Text>
        <Text variant="caption" color="muted">
          {r.code} · posted {ago(r.createdAt)} · searching {currentRadius} km
        </Text>
        {r.neededBy ? (
          <Text variant="caption" color="muted">
            Needed by {new Date(r.neededBy).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
          </Text>
        ) : null}
        {!!r.acceptableConditions?.length && (
          <Text variant="caption" color="muted">
            Accepts: {r.acceptableConditions.map((c) => conditionLabels[c] ?? c).join(", ")}
          </Text>
        )}
        {!!r.description && <Text>{r.description}</Text>}
        {r.status === "cancelled" && !!r.closedReason ? (
          <Text variant="caption" color="danger">
            Cancelled · {cancelReasons.find(([k]) => k === r.closedReason)?.[1] ?? r.closedReason.replace(/_/g, " ")}
          </Text>
        ) : null}
      </View>

      <MediaGallery media={r.media} />

      {open && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Button title="Edit request" variant="secondary" size="sm" onPress={() => router.push({ pathname: "/requests/edit", params: { id: r.id } })} />
          {widenOptions.length > 0 && (
            <Button
              title="Widen search"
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
            title="Cancel request"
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

      <Text variant="heading">Offers ({quotes.length})</Text>
      {quotes.length === 0 ? (
        <EmptyState icon="bell" title={open ? "Waiting for offers" : "No offers"} body={open ? "We've alerted sellers nearby. You'll get a notification when an offer comes in." : undefined} />
      ) : (
        quotes.map((qt, i) => (
          <QuoteCard
            key={qt.id}
            q={qt}
            best={i === 0 && quotes.length > 1}
            accepting={accept.isPending && accept.variables === qt.id}
            onAccept={open ? () => (accept.reset(), setPending(qt.id)) : undefined}
            rejecting={reject.isPending && reject.variables?.quoteId === qt.id}
            onReject={
              open
                ? () => {
                    reject.reset();
                    setRejectReason("");
                    setPendingReject(qt.id);
                  }
                : undefined
            }
          />
        ))
      )}

      <ConfirmDialog
        open={!!pendingReject}
        onOpenChange={(o) => {
          if (!o) setPendingReject(null);
        }}
        title="Decline this offer?"
        description="The seller is told their offer wasn't accepted. You can still accept other offers."
        confirmLabel="Decline offer"
        tone="danger"
        loading={reject.isPending}
        onConfirm={() => void confirmReject()}
      >
        <Input label="Reason (optional)" value={rejectReason} onChangeText={setRejectReason} placeholder="e.g. Price too high, found locally" />
        {reject.error ? <Notice tone="destructive" title="Couldn't decline offer">{reject.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title="Accept this offer?"
        description={pendingQuote ? `${pendingQuote.quantity} from ${pendingQuote.seller?.name ?? "this seller"}. An order is placed right away and the seller is notified.` : undefined}
        confirmLabel="Accept & order"
        loading={accept.isPending}
        onConfirm={confirmAccept}
      >
        {accept.error ? <Notice tone="destructive" title="Couldn't accept">{accept.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={widenOpen}
        onOpenChange={(o) => {
          if (!o) setWidenOpen(false);
        }}
        title="Widen search area?"
        description={`Currently ${currentRadius} km. We'll alert more sellers around you.`}
        confirmLabel={chosenRadius ? `Search ${chosenRadius} km` : "Widen"}
        loading={widen.isPending}
        onConfirm={() => void confirmWiden()}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {widenOptions.map((kmValue) => (
            <Chip key={kmValue} label={`${kmValue} km`} selected={chosenRadius === kmValue} onPress={() => setWidenRadius(kmValue)} />
          ))}
        </View>
        {widen.error ? <Notice tone="destructive" title="Couldn't widen search">{widen.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={(o) => {
          if (!o) setCancelOpen(false);
        }}
        title="Cancel this request?"
        description="It will be closed and open offers will no longer be valid."
        confirmLabel="Cancel request"
        cancelLabel="Keep it"
        tone="danger"
        loading={cancel.isPending}
        onConfirm={() => void confirmCancel()}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {cancelReasons.map(([value, text]) => (
            <Chip key={value} label={text} selected={cancelReason === value} onPress={() => setCancelReason(value)} />
          ))}
        </View>
        {cancel.error ? <Notice tone="destructive" title="Couldn't cancel">{cancel.error.message}</Notice> : null}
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
  const decline = useDeclineRequest(id);
  const withdraw = useWithdrawQuote();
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

  return (
    <Screen
      scroll
      header={<ScreenHeader title="Request" />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.accent} />}
    >
      <View style={{ gap: t.spacing.xs }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.spacing.sm }}>
          <Badge label={urgencyLabels[r.urgency]} tone={r.urgency === "line_down" ? "danger" : r.urgency === "urgent" ? "warning" : "default"} />
          <Badge label={r.status} tone={open ? "accent" : "default"} />
          {r.distanceKm != null && (
            <Text variant="caption" color="muted">
              {km(r.distanceKm)} away
            </Text>
          )}
        </View>
        <Text variant="title">{r.title}</Text>
        <Text color="muted">{[`${r.quantity} ${r.unit}`, r.rawPartNumber, r.brandText ?? r.brandName].filter(Boolean).join(" · ")}</Text>
        <Text variant="caption" color="muted">
          {r.code} · posted {ago(r.createdAt)}
        </Text>
        {!!r.description && <Text>{r.description}</Text>}
      </View>

      <MediaGallery media={r.media} />

      {buyer && (
        <Card>
          <Text variant="caption" color="muted">
            Buyer
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            <Text variant="heading" style={{ flex: 1 }}>
              {buyer.name}
            </Text>
            <Badge label={buyer.verificationStatus === "verified" ? "Verified" : "Unverified"} tone={buyer.verificationStatus === "verified" ? "success" : "warning"} />
          </View>
          <Text color="muted" numberOfLines={2}>
            {[buyer.businessType ? label(buyer.businessType) : null, buyer.city, buyer.state].filter(Boolean).join(" · ")}
          </Text>
          {buyer.rating && buyer.rating.count > 0 && (
            <Text variant="caption" color="muted">
              ★ {buyer.rating.avg.toFixed(1)} from {buyer.rating.count} review{buyer.rating.count === 1 ? "" : "s"} · {buyer.ordersCompleted ?? 0} orders completed
            </Text>
          )}
          <Text variant="caption" color="muted">
            Budget and exact location stay private.
          </Text>
        </Card>
      )}

      <Card>
        <Text variant="label">What the buyer accepts</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {(r.acceptableConditions ?? []).map((c) => (
            <Badge key={c} label={conditionLabels[c] ?? c} />
          ))}
        </View>
        <Text color="muted">
          {r.acceptEquivalents === false ? "Exact part only" : "Equivalent part OK"} ·{" "}
          {r.deliveryPreference === "pickup" ? "Pickup only" : r.deliveryPreference === "delivery" ? "Needs delivery" : "Pickup or delivery"}
        </Text>
        {r.machineInfo ? <Text color="muted">Machine: {r.machineInfo}</Text> : null}
        {r.neededBy ? (
          <Text variant="caption" color="muted">
            Needed by {new Date(r.neededBy).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
          </Text>
        ) : null}
        <Text variant="caption" color="muted">
          {closed ? `Closed ${r.status}` : `Expires ${new Date(r.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}
        </Text>
      </Card>

      {liveQuote && (
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="heading">Your offer</Text>
          <QuoteCard q={liveQuote} />
          <Text variant="caption" color="muted">
            {liveQuote.createdAt ? `Sent ${ago(liveQuote.createdAt)}. ` : ""}The buyer sees your name and rating.
          </Text>
          {open && (
            <Button
              title="Withdraw offer"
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
              ? "Buyer didn't accept your offer"
              : myQuote.status === "withdrawn"
                ? "You withdrew your offer"
                : `Offer ${label(myQuote.status)}`
          }
        >
          {myQuote.rejectionReason || (myQuote.status === "withdrawn" ? "Send a fresh offer if you still have the part." : "You can send another offer while the request stays open.")}
        </Notice>
      )}

      {declined && (
        <Notice tone="warning" title="You declined this request">
          {label(routing?.declineReason ?? "other")}. It no longer shows in your waiting inbox.
        </Notice>
      )}

      {!liveQuote && open && !declined && (
        <Card style={{ gap: t.spacing.md }}>
          <View style={{ gap: t.spacing.xxs }}>
            <Text variant="heading">Have this part?</Text>
            <Text color="muted">Send your price, condition and how fast it can be ready. One live offer per request.</Text>
          </View>
          <Button title="Send a quote" size="lg" onPress={() => router.push(`/quote/${id}`)} />
          {routing && (
            <Button
              title="Don't have it"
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
        <Notice tone="warning" title="This request is closed">
          It is no longer accepting offers.
        </Notice>
      )}

      <ConfirmDialog
        open={withdrawOpen}
        onOpenChange={(o) => {
          if (!o) setWithdrawOpen(false);
        }}
        title="Withdraw this offer?"
        description={liveQuote ? `${rupees(liveQuote.unitPricePaise)} for ${liveQuote.partDescription}. The buyer will no longer see it.` : undefined}
        confirmLabel="Withdraw"
        tone="danger"
        loading={withdraw.isPending}
        onConfirm={() => void confirmWithdraw()}
      >
        {withdraw.error ? <Notice tone="destructive" title="Couldn't withdraw">{withdraw.error.message}</Notice> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={declineOpen}
        onOpenChange={(o) => {
          if (!o) setDeclineOpen(false);
        }}
        title="Decline this request?"
        description="It disappears from your inbox. Tell us why so we send you better matches."
        confirmLabel="Decline"
        loading={decline.isPending}
        onConfirm={() => void confirmDecline()}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {(
            [
              ["not_in_stock", "Not in stock"],
              ["dont_deal_in_this", "Don't deal in this"],
              ["too_far", "Too far"],
              ["other", "Other"],
            ] as const
          ).map(([value, text]) => (
            <Chip key={value} label={text} selected={declineReason === value} onPress={() => setDeclineReason(value)} />
          ))}
        </View>
        {decline.error ? <Notice tone="destructive" title="Couldn't decline">{decline.error.message}</Notice> : null}
      </ConfirmDialog>
    </Screen>
  );
}
