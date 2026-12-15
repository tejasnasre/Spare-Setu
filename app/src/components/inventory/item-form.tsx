import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Button, Card, Chip, Icon, Input, Notice, Switch, Text } from "@/components/ui";
import { pickImageFromLibrary, uploadMedia, type PickedFile } from "@/lib/media";
import type { InventoryInput } from "@/lib/queries";
import { conditionLabels, rupees } from "@/lib/format";
import type { Condition, InventoryItem, InventoryStatus } from "@/lib/types";
import { startCapture, useCaptureResult } from "@/stores/capture";
import { useAppTheme } from "@/theme";

const conditions = Object.keys(conditionLabels) as Condition[];
const units = ["piece", "set", "pair", "metre", "kg", "litre", "box", "roll"] as const;
const gstRates = [0, 3, 5, 12, 18, 28] as const;
const maxPhotos = 6;
const captureTarget = "inventory-photo";

type LocalPhoto = PickedFile & { key: string };

/**
 * Shared add/edit stock form: only a title and quantity are required. Photos are
 * uploaded on save and linked to the item.
 */
export function InventoryItemForm({
  initial,
  submitLabel,
  saving,
  error,
  onSubmit,
}: {
  initial?: InventoryItem;
  submitLabel: string;
  saving: boolean;
  error?: string | null;
  onSubmit: (input: InventoryInput) => void | Promise<void>;
}) {
  const t = useAppTheme();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [partNumber, setPartNumber] = useState(initial?.rawPartNumber ?? "");
  const [brand, setBrand] = useState(initial?.brandText ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [condition, setCondition] = useState<Condition>(initial?.condition ?? "new");
  const [quantityText, setQuantityText] = useState(String(initial?.quantity ?? 1));
  const [unit, setUnit] = useState<string>(initial?.unit ?? "piece");
  const [priceOnRequest, setPriceOnRequest] = useState(initial ? initial.unitPricePaise == null : false);
  const [priceText, setPriceText] = useState(initial?.unitPricePaise != null ? String(initial.unitPricePaise / 100) : "");
  const [gst, setGst] = useState<number>(initial?.gstRatePercent != null ? Number(initial.gstRatePercent) : 18);
  const [hsn, setHsn] = useState(initial?.hsnCode ?? "");
  const [minOrder, setMinOrder] = useState(initial?.minOrderQuantity != null ? String(initial.minOrderQuantity) : "");
  const [storeLocation, setStoreLocation] = useState(initial?.storeLocation ?? "");
  const [status, setStatus] = useState<InventoryStatus>(initial?.status ?? "active");
  const [existingMedia, setExistingMedia] = useState<{ id: string; url: string }[]>(initial?.media ?? []);
  const [newPhotos, setNewPhotos] = useState<LocalPhoto[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useCaptureResult(
    captureTarget,
    useCallback((r) => {
      setLocalError(null);
      setNewPhotos((prev) => (prev.length >= maxPhotos ? prev : [...prev, { key: `${Date.now()}-${prev.length}`, uri: r.uri, name: r.name, mimeType: r.mimeType }]));
    }, []),
  );

  const totalPhotos = existingMedia.length + newPhotos.length;
  const busy = saving || uploading;

  async function addFromLibrary() {
    if (totalPhotos >= maxPhotos) return;
    setLocalError(null);
    try {
      const picked = await pickImageFromLibrary();
      if (picked) setNewPhotos((prev) => [...prev, { key: `${Date.now()}-${prev.length}`, ...picked }]);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Couldn't open the gallery.");
    }
  }

  function openCamera() {
    if (totalPhotos >= maxPhotos) return;
    setLocalError(null);
    startCapture(captureTarget);
    router.push({ pathname: "/camera", params: { target: captureTarget } });
  }

  function adjustQuantity(delta: number) {
    const current = /^\d+$/.test(quantityText.trim()) ? Number(quantityText.trim()) : 0;
    setQuantityText(String(Math.max(0, Math.min(1_000_000, current + delta))));
  }

  async function save() {
    setLocalError(null);
    if (!title.trim()) {
      setLocalError("Add a part name or description.");
      return;
    }
    const qtyRaw = quantityText.trim();
    const qty = /^\d+$/.test(qtyRaw) ? Number(qtyRaw) : NaN;
    if (!Number.isFinite(qty) || qty < 0 || qty > 1_000_000) {
      setLocalError("Quantity must be a whole number between 0 and 10,00,000.");
      return;
    }
    let unitPricePaise: number | null = null;
    if (!priceOnRequest && priceText.trim()) {
      const priceNumber = Number(priceText.replace(/[^0-9.]/g, ""));
      if (!Number.isFinite(priceNumber) || priceNumber < 0) {
        setLocalError("Enter a valid price in ₹, or mark it as price on request.");
        return;
      }
      unitPricePaise = Math.round(priceNumber * 100);
    }
    if (hsn.trim() && !/^[0-9]{4,8}$/.test(hsn.trim())) {
      setLocalError("HSN code must be 4 to 8 digits.");
      return;
    }
    let minOrderQuantity: number | undefined;
    if (minOrder.trim()) {
      const minOrderNumber = /^\d+$/.test(minOrder.trim()) ? Number(minOrder.trim()) : NaN;
      if (!Number.isFinite(minOrderNumber) || minOrderNumber < 1) {
        setLocalError("Minimum order must be a whole number of at least 1.");
        return;
      }
      minOrderQuantity = minOrderNumber;
    }

    setUploading(true);
    try {
      const uploaded = await Promise.all(
        newPhotos.map((photo) => uploadMedia({ uri: photo.uri, name: photo.name, mimeType: photo.mimeType }, "part_image")),
      );
      const mediaIds = [...existingMedia.map((m) => m.id), ...uploaded.map((m) => m.id)];
      const effectiveStatus: InventoryStatus = qty === 0 && status === "active" ? "out_of_stock" : status;
      const input: InventoryInput = {
        title: title.trim(),
        rawPartNumber: partNumber.trim() || undefined,
        brandText: brand.trim() || undefined,
        description: description.trim() || undefined,
        condition,
        quantity: qty,
        unit: unit as InventoryInput["unit"],
        unitPricePaise,
        gstRatePercent: gst,
        hsnCode: hsn.trim() || undefined,
        minOrderQuantity,
        storeLocation: storeLocation.trim() || undefined,
        status: effectiveStatus,
        mediaIds,
      };
      await onSubmit(input);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Couldn't save this item. Try again.");
    } finally {
      setUploading(false);
    }
  }

  const shownError = localError ?? error;

  return (
    <View style={{ gap: t.spacing.lg }}>
      <Input
        label="Part name / description"
        value={title}
        onChangeText={setTitle}
        placeholder="e.g. SKF 6205-2RS deep groove bearing"
      />
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label="Part number" value={partNumber} onChangeText={setPartNumber} placeholder="Optional" autoCapitalize="characters" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Brand" value={brand} onChangeText={setBrand} placeholder="Optional" />
        </View>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Condition</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {conditions.map((c) => (
            <Chip key={c} label={conditionLabels[c] ?? c} selected={condition === c} onPress={() => setCondition(c)} />
          ))}
        </View>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Quantity in stock</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <Button title="−" variant="secondary" size="sm" disabled={busy} onPress={() => adjustQuantity(-1)} />
          <Input
            value={quantityText}
            onChangeText={(v) => setQuantityText(v.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
            style={{ flex: 1, textAlign: "center" }}
            placeholder="0"
          />
          <Button title="+" variant="secondary" size="sm" disabled={busy} onPress={() => adjustQuantity(1)} />
        </View>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Unit</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {units.map((u) => (
            <Chip key={u} label={u === "metre" ? "metre" : u} selected={unit === u} onPress={() => setUnit(u)} />
          ))}
        </View>
      </View>

      <Switch checked={priceOnRequest} onCheckedChange={setPriceOnRequest}>
        <Switch.Content>
          <Switch.Label>Price on request</Switch.Label>
          <Switch.Description>Buyers see the item but ask you for the price.</Switch.Description>
        </Switch.Content>
        <Switch.Track>
          <Switch.Thumb />
        </Switch.Track>
      </Switch>

      {!priceOnRequest && (
        <View style={{ gap: t.spacing.xs }}>
          <Input
            label="Price per unit (₹)"
            value={priceText}
            onChangeText={setPriceText}
            keyboardType="decimal-pad"
            placeholder="e.g. 1250"
          />
          {priceText.trim() !== "" && Number.isFinite(Number(priceText.replace(/[^0-9.]/g, ""))) && (
            <Text variant="caption" color="muted">
              {rupees(Math.round(Number(priceText.replace(/[^0-9.]/g, "")) * 100))} per {unit} + {gst}% GST
            </Text>
          )}
        </View>
      )}

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">GST rate</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {gstRates.map((rate) => (
            <Chip key={rate} label={`${rate}%`} selected={gst === rate} onPress={() => setGst(rate)} />
          ))}
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label="HSN code (optional)" value={hsn} onChangeText={setHsn} keyboardType="number-pad" placeholder="4–8 digits" />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            label="Min order (optional)"
            value={minOrder}
            onChangeText={(v) => setMinOrder(v.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
            placeholder="e.g. 2"
          />
        </View>
      </View>

      <Input label="Store location (optional)" value={storeLocation} onChangeText={setStoreLocation} placeholder="e.g. Rack B4 / Shop counter" />

      {initial && (
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="label">Listing status</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
            {(initial.status === "archived" ? (["archived", "active", "paused", "out_of_stock"] as InventoryStatus[]) : (["active", "paused", "out_of_stock"] as InventoryStatus[])).map((s) => (
              <Chip
                key={s}
                label={s === "out_of_stock" ? "Sold out" : s === "active" ? "Active" : s === "paused" ? "Paused" : "Archived"}
                selected={status === s}
                onPress={() => setStatus(s)}
              />
            ))}
          </View>
        </View>
      )}

      <Input
        label="Notes (optional)"
        value={description}
        onChangeText={setDescription}
        placeholder="Specs, superseded part numbers, condition details…"
        multiline
        style={{ minHeight: 80, textAlignVertical: "top" }}
      />

      <View style={{ gap: t.spacing.sm }}>
        <View style={{ gap: t.spacing.xxs }}>
          <Text variant="label">Photos (optional)</Text>
          <Text variant="caption" color="muted">
            Buyers are more likely to trust listings with a clear photo of the part or label.
          </Text>
        </View>
        {totalPhotos > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
            {existingMedia.map((m) => (
              <View key={m.id}>
                <Image source={{ uri: m.url }} style={{ width: 96, height: 96, borderRadius: t.radius.lg, backgroundColor: t.colors.default }} contentFit="cover" />
                <Pressable
                  accessibilityLabel="Remove photo"
                  hitSlop={8}
                  onPress={() => setExistingMedia((prev) => prev.filter((x) => x.id !== m.id))}
                  style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.background }}
                >
                  <Icon name="close" size={14} />
                </Pressable>
              </View>
            ))}
            {newPhotos.map((photo) => (
              <View key={photo.key}>
                <Image source={{ uri: photo.uri }} style={{ width: 96, height: 96, borderRadius: t.radius.lg, backgroundColor: t.colors.default }} contentFit="cover" />
                <Pressable
                  accessibilityLabel="Remove photo"
                  hitSlop={8}
                  onPress={() => setNewPhotos((prev) => prev.filter((x) => x.key !== photo.key))}
                  style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.background }}
                >
                  <Icon name="close" size={14} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        )}
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          <Button title="Camera" variant="secondary" size="sm" disabled={totalPhotos >= maxPhotos || busy} onPress={openCamera} />
          <Button title="Gallery" variant="secondary" size="sm" disabled={totalPhotos >= maxPhotos || busy} onPress={() => void addFromLibrary()} />
        </View>
      </View>

      {shownError ? (
        <Notice tone="destructive" title="Couldn't save item">
          {shownError}
        </Notice>
      ) : null}
      {uploading ? (
        <Card>
          <Text color="muted">Uploading photos…</Text>
        </Card>
      ) : null}
      <Button title={submitLabel} size="lg" loading={busy} disabled={busy || !title.trim()} onPress={() => void save()} />
    </View>
  );
}
