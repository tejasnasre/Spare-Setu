import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, ConfirmDialog, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { InventoryItemForm } from "@/components/inventory/item-form";
import { useConfirmInventory, useDeleteInventory, useInventoryItem, useUpdateInventory } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { ago } from "@/lib/format";
import type { InventoryStatus } from "@/lib/types";

const STALE_MS = 30 * 864e5;

function isStale(item: { status: InventoryStatus; lastConfirmedAt: string }) {
  return item.status === "active" && Date.now() - new Date(item.lastConfirmedAt).getTime() > STALE_MS;
}

function statusLabel(status: InventoryStatus) {
  return status === "out_of_stock" ? "Sold out" : status === "active" ? "Active" : status === "paused" ? "Paused" : "Archived";
}

function statusTone(status: InventoryStatus) {
  if (status === "active") return "success" as const;
  if (status === "paused") return "warning" as const;
  if (status === "out_of_stock") return "danger" as const;
  return "default" as const;
}

export default function InventoryItemScreen() {
  const t = useAppTheme();
  const viewer = useViewer();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useInventoryItem(id, viewer.ready);
  const update = useUpdateInventory(id);
  const confirmStock = useConfirmInventory();
  const del = useDeleteInventory();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [archivedMsg, setArchivedMsg] = useState(false);
  const [actionNote, setActionNote] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  if (q.isPending) {
    return (
      <Screen header={<ScreenHeader title="Stock item" />} style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen header={<ScreenHeader title="Stock item" />}>
        <ErrorBox error={q.error ?? new Error("Couldn't load this item.")} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }

  const item = q.data;
  const stale = isStale(item);
  const actionBusy = update.isPending || confirmStock.isPending;

  async function confirmFresh() {
    setActionNote(null);
    setActionError(null);
    try {
      await confirmStock.mutateAsync([item.id]);
      setActionNote("Confirmed still in stock. It now ranks fresh for nearby buyers.");
      void q.refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Couldn't confirm stock.");
    }
  }

  async function setStatus(status: InventoryStatus) {
    setActionNote(null);
    setActionError(null);
    try {
      await update.mutateAsync({ status });
      setFormKey((k) => k + 1);
      setActionNote(status === "active" ? "Item is active again and visible to buyers." : status === "out_of_stock" ? "Marked sold out. Buyers won't order it." : "Listing paused.");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Couldn't update status.");
    }
  }

  async function deleteItem() {
    try {
      const res = await del.mutateAsync(item.id);
      setDeleteOpen(false);
      if (res.archived) {
        setArchivedMsg(true);
        void q.refetch();
        setFormKey((k) => k + 1);
      } else {
        router.back();
      }
    } catch {
      // Shown inside the dialog via del.error.
    }
  }

  return (
    <Screen
      scroll
      header={<ScreenHeader title="Stock item" />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
    >
      <Card style={{ gap: t.spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.spacing.xs }}>
          <Badge label={statusLabel(item.status)} tone={statusTone(item.status)} />
          {stale && <Badge label="Check stock" tone="warning" />}
          <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
            Confirmed {ago(item.lastConfirmedAt)}
          </Text>
        </View>
        {item.reservedQuantity > 0 && (
          <Text variant="caption" color="muted">
            {item.reservedQuantity} {item.unit}
            {item.reservedQuantity === 1 ? "" : "s"} reserved by open orders — quantity cannot go below this.
          </Text>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Button title="Still in stock" variant="secondary" size="sm" loading={confirmStock.isPending} disabled={actionBusy} onPress={() => void confirmFresh()} />
          {item.status === "active" ? (
            <Button title="Mark sold out" variant="secondary" size="sm" disabled={actionBusy} onPress={() => void setStatus("out_of_stock")} />
          ) : (
            <Button title="Relist as active" variant="secondary" size="sm" disabled={actionBusy} onPress={() => void setStatus("active")} />
          )}
          <Button
            title="Delete"
            variant="secondary"
            size="sm"
            disabled={actionBusy}
            onPress={() => {
              del.reset();
              setDeleteOpen(true);
            }}
          />
        </View>
      </Card>

      {actionNote && (
        <Notice tone="success" title="Updated">
          {actionNote}
        </Notice>
      )}
      {actionError && (
        <Notice tone="destructive" title="Couldn't update item">
          {actionError}
        </Notice>
      )}
      {archivedMsg && (
        <Notice tone="warning" title="Item archived">
          This item has past orders, so we archived it instead of deleting it to keep the order records intact. It no longer shows to buyers.
        </Notice>
      )}

      <InventoryItemForm
        key={`${formKey}-${item.updatedAt ?? item.lastConfirmedAt}`}
        initial={item}
        submitLabel="Save changes"
        saving={update.isPending}
        error={update.error?.message}
        onSubmit={async (input) => {
          await update.mutateAsync(input);
          router.back();
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this stock item?"
        description="It will stop showing to buyers. Items with past orders are archived instead of deleted."
        confirmLabel={del.isPending ? "Deleting…" : "Delete item"}
        cancelLabel="Keep it"
        tone="danger"
        loading={del.isPending}
        onConfirm={() => void deleteItem()}
      >
        {del.error ? (
          <Notice tone="destructive" title="Couldn't delete item">
            {del.error.message}
          </Notice>
        ) : null}
      </ConfirmDialog>
    </Screen>
  );
}
