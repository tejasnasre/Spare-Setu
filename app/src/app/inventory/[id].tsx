import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, ConfirmDialog, Notice, PartQr, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { InventoryItemForm } from "@/components/inventory/item-form";
import { useConfirmInventory, useDeleteInventory, useInventoryItem, useUpdateInventory } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { ago, inventoryStatusLabel, num, unitFor } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import type { InventoryStatus } from "@/lib/types";

const STALE_MS = 30 * 864e5;

function isStale(item: { status: InventoryStatus; lastConfirmedAt: string }) {
  return item.status === "active" && Date.now() - new Date(item.lastConfirmedAt).getTime() > STALE_MS;
}

function statusTone(status: InventoryStatus) {
  if (status === "active") return "success" as const;
  if (status === "paused") return "warning" as const;
  if (status === "out_of_stock") return "danger" as const;
  return "default" as const;
}

export default function InventoryItemScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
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
      <Screen header={<ScreenHeader title={tr("inventory.itemTitle")} />} style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen header={<ScreenHeader title={tr("inventory.itemTitle")} />}>
        <ErrorBox error={q.error ?? new Error(tr("inventory.couldntLoadItem"))} onRetry={() => void q.refetch()} />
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
      setActionNote(tr("inventory.confirmedStillInStock"));
      void q.refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : tr("inventory.couldntConfirmStockShort"));
    }
  }

  async function setStatus(status: InventoryStatus) {
    setActionNote(null);
    setActionError(null);
    try {
      await update.mutateAsync({ status });
      setFormKey((k) => k + 1);
      setActionNote(status === "active" ? tr(viewer.business?.privateMode ? "privacy.relisted" : "inventory.itemActiveAgain") : status === "out_of_stock" ? tr("inventory.markedSoldOut") : tr("inventory.listingPaused"));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : tr("inventory.couldntUpdateStatus"));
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
      header={<ScreenHeader title={tr("inventory.itemTitle")} />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
    >
      <Card style={{ gap: t.spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.spacing.xs }}>
          <Badge label={inventoryStatusLabel(item.status)} tone={statusTone(item.status)} />
          {stale && <Badge label={tr("inventory.checkStock")} tone="warning" />}
          <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
            {tr("inventory.confirmedAgo", { ago: ago(item.lastConfirmedAt) })}
          </Text>
        </View>
        {item.reservedQuantity > 0 && (
          <Text variant="caption" color="muted">
            {tr(item.reservedQuantity === 1 ? "inventory.reservedNote_one" : "inventory.reservedNote_other", { count: num(item.reservedQuantity), unit: unitFor(item.reservedQuantity, item.unit) })}
          </Text>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          <Button title={tr("inventory.stillInStock")} variant="secondary" size="sm" loading={confirmStock.isPending} disabled={actionBusy} onPress={() => void confirmFresh()} />
          {item.status === "active" ? (
            <Button title={tr("inventory.markSoldOut")} variant="secondary" size="sm" disabled={actionBusy} onPress={() => void setStatus("out_of_stock")} />
          ) : (
            <Button title={tr("inventory.relistActive")} variant="secondary" size="sm" disabled={actionBusy} onPress={() => void setStatus("active")} />
          )}
          <Button
            title={tr("inventory.delete")}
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

      {item.rawPartNumber ? <PartQr partNumber={item.rawPartNumber} /> : null}

      {actionNote && (
        <Notice tone="success" title={tr("inventory.updated")}>
          {actionNote}
        </Notice>
      )}
      {actionError && (
        <Notice tone="destructive" title={tr("inventory.couldntUpdateItem")}>
          {actionError}
        </Notice>
      )}
      {archivedMsg && (
        <Notice tone="warning" title={tr("inventory.itemArchivedTitle")}>
          {tr("inventory.itemArchivedBody")}
        </Notice>
      )}

      <InventoryItemForm
        key={`${formKey}-${item.updatedAt ?? item.lastConfirmedAt}`}
        initial={item}
        submitLabel={tr("inventory.saveChanges")}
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
        title={tr("inventory.deleteTitle")}
        description={tr("inventory.deleteDescription")}
        confirmLabel={del.isPending ? tr("inventory.deleting") : tr("inventory.deleteItem")}
        cancelLabel={tr("inventory.keepIt")}
        tone="danger"
        loading={del.isPending}
        onConfirm={() => void deleteItem()}
      >
        {del.error ? (
          <Notice tone="destructive" title={tr("inventory.couldntDeleteItem")}>
            {del.error.message}
          </Notice>
        ) : null}
      </ConfirmDialog>
    </Screen>
  );
}
