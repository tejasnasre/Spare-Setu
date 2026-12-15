import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Button, Card, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState } from "@/components/shop";
import { useCreateInventory } from "@/lib/queries";
import { useInventoryDraftStore } from "@/stores/inventory-draft";

/** Review scanned labels or OCR register lines, fix details, then save them as stock items. */
export default function InventoryReviewScreen() {
  const t = useAppTheme();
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
      setError(`Row ${emptyIndex + 1} needs a part name before saving.`);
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
        failures.push(`${draft.title.trim() || "Untitled"}: ${e instanceof Error ? e.message : "couldn't save"}`);
      }
    }
    succeeded.forEach((key) => removeDraft(key));
    setSaving(false);
    if (failures.length === 0) {
      clear();
      router.back();
    } else {
      setError(`Saved ${succeeded.length} item${succeeded.length === 1 ? "" : "s"}, ${failures.length} failed — ${failures.join("; ")}`);
    }
  }

  return (
    <Screen scroll header={<ScreenHeader title="Review stock" />} style={{ gap: t.spacing.lg }}>
      {!drafts.length ? (
        <EmptyState
          icon="box"
          title="Nothing to review"
          body="Scan part labels or read a stock register photo to bring rows here, or add an item manually."
          action="Add item manually"
          onAction={() => router.replace("/inventory/new")}
        />
      ) : (
        <>
          <Text color="muted">
            {drafts.length} item{drafts.length === 1 ? "" : "s"} ready. Edit names, part numbers and quantities, then save to your stock.
          </Text>
          {drafts.map((draft, index) => (
            <Card key={draft.key} style={{ gap: t.spacing.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text variant="label" color="muted">
                  Item {index + 1}
                </Text>
                <Button title="Remove" size="sm" variant="secondary" disabled={saving} onPress={() => removeDraft(draft.key)} />
              </View>
              <Input
                placeholder="Part name / description"
                value={draft.title}
                onChangeText={(v) => updateDraft(draft.key, { title: v })}
                autoCapitalize="sentences"
              />
              <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
                <View style={{ flex: 1.4 }}>
                  <Input
                    label="Part number"
                    placeholder="Optional"
                    value={draft.rawPartNumber ?? ""}
                    onChangeText={(v) => updateDraft(draft.key, { rawPartNumber: v })}
                    autoCapitalize="characters"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Input
                    label="Qty"
                    value={String(draft.quantity)}
                    onChangeText={(v) => updateDraft(draft.key, { quantity: Number(v.replace(/[^0-9]/g, "")) || 0 })}
                    keyboardType="number-pad"
                  />
                </View>
              </View>
              {draft.unitPricePaise != null && (
                <Text variant="caption" color="muted">
                  Detected price: ₹{(draft.unitPricePaise / 100).toLocaleString("en-IN")} — edit later if needed.
                </Text>
              )}
            </Card>
          ))}
          <Button title="Add another item" variant="secondary" onPress={addDraft} disabled={saving} />
          {error && (
            <Notice tone="destructive" title="Some items weren't saved">
              {error}
            </Notice>
          )}
          <Button
            title={`Save ${drafts.length} item${drafts.length === 1 ? "" : "s"} to stock`}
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
