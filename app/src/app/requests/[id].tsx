import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, ConfirmDialog, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, QuoteCard } from "@/components/shop";
import { MediaGallery } from "@/components/media/attachments";
import { useAcceptQuote, useCancelRequest, useRequest, useWidenRequest } from "@/lib/queries";
import { ago, conditionLabels, urgencyLabels } from "@/lib/format";

const cancelReasons = [
  ["found_elsewhere", "Found elsewhere"],
  ["repaired_in_house", "Repaired in-house"],
  ["no_longer_needed", "No longer needed"],
  ["wrong_details", "Wrong details"],
  ["other", "Other"],
] as const;

type CancelReason = (typeof cancelReasons)[number][0];

/** Buyer view of a request: offers sorted by fastest, one tap to accept. */
export default function RequestDetail() {
  const t = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRequest(id);
  const accept = useAcceptQuote(id);
  const widen = useWidenRequest(id);
  const cancel = useCancelRequest(id);
  const [code, setCode] = useState<{ code: string; orderId: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [widenOpen, setWidenOpen] = useState(false);
  const [widenRadius, setWidenRadius] = useState<number | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<CancelReason>("found_elsewhere");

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

  const data = q.data;
  if (data.view !== "buyer") {
    return (
      <Screen header={<ScreenHeader title="Request" />}>
        <ErrorBox error={new Error("This request is not yours to manage here.")} onRetry={() => q.refetch()} />
      </Screen>
    );
  }

  const { request: r, quotes = [] } = data;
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
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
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
        quotes.map((qt, i) => <QuoteCard key={qt.id} q={qt} best={i === 0 && quotes.length > 1} accepting={accept.isPending && accept.variables === qt.id} onAccept={open ? () => (accept.reset(), setPending(qt.id)) : undefined} />)
      )}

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
