import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Button, Card, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState } from "@/components/shop";
import { useCreateInventory } from "@/lib/queries";
import { useInventoryDraftStore } from "@/stores/inventory-draft";
import { useTranslation } from "@/lib/i18n";
import { num, rupees } from "@/lib/format";

/** Review scanned labels or OCR register lines, fix details, then save them as stock items. */
export default function InventoryReviewScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const drafts = useInventoryDraftStore((s) => s.drafts);
  const source = useInventoryDraftStore((s) => s.source);
  const updateDraft = useInventoryDraftStore((s) => s.updateDraft);
  const removeDraft = useInventoryDraftStore((s) => s.removeDraft);
  const addDraft = useInventoryDraftStore((s) => s.addDraft);
  const clear = useInventoryDraftStore((s) => s.clear);
  const create = useCreateInventory();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveAll() {
    setError(null);
    const emptyIndex = drafts.findIndex((d) => !d.title.trim());
    if (emptyIndex >= 0) {
      setError(tr("inventory.rowNeedsName", { index: num(emptyIndex + 1) }));
      return;
    }
    setSaving(true);
    const succeeded: string[] = [];
    const failures: string[] = [];
    for (const draft of drafts) {
      try {
        await create.mutateAsync({
          title: draft.title.trim(),
          rawPartNumber: draft.rawPartNumber?.trim() || undefined,
          brandText: draft.brandText?.trim() || undefined,
          quantity: Number.isFinite(draft.quantity) && draft.quantity >= 0 ? Math.floor(draft.quantity) : 1,
          condition: draft.condition ?? "new",
          unitPricePaise: draft.unitPricePaise ?? null,
          source: source === "photo" ? "photo" : "manual",
        });
        succeeded.push(draft.key);
      } catch (e) {
        failures.push(`${draft.title.trim() || tr("inventory.untitled")}: ${e instanceof Error ? e.message : tr("inventory.couldntSaveShort")}`);
      }
    }
    succeeded.forEach((key) => removeDraft(key));
    setSaving(false);
    if (failures.length === 0) {
      clear();
      router.back();
    } else {
      setError(tr(succeeded.length === 1 ? "inventory.savedSummary_one" : "inventory.savedSummary_other", { saved: num(succeeded.length), failed: num(failures.length), failures: failures.join("; ") }));
    }
  }

  return (
    <Screen scroll header={<ScreenHeader title={tr("inventory.reviewTitle")} />} style={{ gap: t.spacing.lg }}>
      {!drafts.length ? (
        <EmptyState
          icon="box"
          title={tr("inventory.nothingToReviewTitle")}
          body={tr("inventory.nothingToReviewBody")}
          action={tr("inventory.addItemManually")}
          onAction={() => router.replace("/inventory/new")}
        />
      ) : (
        <>
          <Text color="muted">
            {tr(drafts.length === 1 ? "inventory.readyLine_one" : "inventory.readyLine_other", { count: num(drafts.length) })}
          </Text>
          {drafts.map((draft, index) => (
            <Card key={draft.key} style={{ gap: t.spacing.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text variant="label" color="muted">
                  {tr("inventory.itemLabel", { index: num(index + 1) })}
                </Text>
                <Button title={tr("common.remove")} size="sm" variant="secondary" disabled={saving} onPress={() => removeDraft(draft.key)} />
              </View>
              <Input
                placeholder={tr("inventory.partNamePlaceholder")}
                value={draft.title}
                onChangeText={(v) => updateDraft(draft.key, { title: v })}
                autoCapitalize="sentences"
              />
              <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
                <View style={{ flex: 1.4 }}>
                  <Input
                    label={tr("inventory.partNumber")}
                    placeholder={tr("common.optional")}
                    value={draft.rawPartNumber ?? ""}
                    onChangeText={(v) => updateDraft(draft.key, { rawPartNumber: v })}
                    autoCapitalize="characters"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Input
                    label={tr("inventory.qty")}
                    value={String(draft.quantity)}
                    onChangeText={(v) => updateDraft(draft.key, { quantity: Number(v.replace(/[^0-9]/g, "")) || 0 })}
                    keyboardType="number-pad"
                  />
                </View>
              </View>
              {draft.unitPricePaise != null && (
                <Text variant="caption" color="muted">
                  {tr("inventory.detectedPrice", { price: rupees(draft.unitPricePaise) })}
                </Text>
              )}
            </Card>
          ))}
          <Button title={tr("inventory.addAnotherItem")} variant="secondary" onPress={addDraft} disabled={saving} />
          {error && (
            <Notice tone="destructive" title={tr("inventory.someItemsNotSaved")}>
              {error}
            </Notice>
          )}
          <Button
            title={tr(drafts.length === 1 ? "inventory.saveToStock_one" : "inventory.saveToStock_other", { count: num(drafts.length) })}
            size="lg"
            loading={saving}
            disabled={saving}
            onPress={() => void saveAll()}
          />
        </>
      )}
    </Screen>
  );
}
