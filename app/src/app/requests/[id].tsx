import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Card, ConfirmDialog, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState, ErrorBox, Loading, QuoteCard } from "@/components/shop";
import { MediaGallery } from "@/components/media/attachments";
import { useAcceptQuote, useRequest } from "@/lib/queries";
import { ago, urgencyLabels } from "@/lib/format";

/** Buyer view of a request: offers sorted by fastest, one tap to accept. */
export default function RequestDetail() {
  const t = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRequest(id);
  const accept = useAcceptQuote(id);
  const [code, setCode] = useState<{ code: string; orderId: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);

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

  const { request: r, quotes = [] } = q.data;
  const open = r.status === "open" || r.status === "quoted";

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
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          <Badge label={urgencyLabels[r.urgency]} tone={r.urgency === "line_down" ? "danger" : r.urgency === "urgent" ? "warning" : "default"} />
          <Badge label={r.status} />
        </View>
        <Text variant="title">{r.title}</Text>
        <Text color="muted">
          {[`${r.quantity} ${r.unit}`, r.rawPartNumber, r.brandText].filter(Boolean).join(" · ")}
        </Text>
        <Text variant="caption" color="muted">
          {r.code} · posted {ago(r.createdAt)}
        </Text>
        {!!r.description && <Text>{r.description}</Text>}
      </View>

      <MediaGallery media={r.media} />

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
    </Screen>
  );
}
