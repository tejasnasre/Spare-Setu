import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Button, Chip, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { useRequest, useUpdateRequest } from "@/lib/queries";
import { conditionKeys, conditionLabel, num } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import type { Condition } from "@/lib/types";

const conditions = conditionKeys as unknown as Condition[];

/** Buyer edits an open request: title, details, quantity, budget and accepted conditions. */
export default function EditRequestScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRequest(id);
  const update = useUpdateRequest(id);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [partNumber, setPartNumber] = useState("");
  const [brand, setBrand] = useState("");
  const [machineInfo, setMachineInfo] = useState("");
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState(1);
  const [budget, setBudget] = useState("");
  const [accepted, setAccepted] = useState<Condition[]>(["new", "new_old_stock"]);

  if (q.isPending) {
    return (
      <Screen style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  }
  if (q.error) {
    return (
      <Screen header={<ScreenHeader title={tr("editRequest.title")} />}>
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  }
  if (q.data.view !== "buyer") {
    return (
      <Screen header={<ScreenHeader title={tr("editRequest.title")} />}>
        <ErrorBox error={new Error(tr("editRequest.onlyBuyerError"))} />
      </Screen>
    );
  }

  const r = q.data.request;
  if (loadedId !== r.id) {
    setLoadedId(r.id);
    setTitle(r.title);
    setPartNumber(r.rawPartNumber ?? "");
    setBrand(r.brandText ?? "");
    setMachineInfo(r.machineInfo ?? "");
    setNotes(r.description ?? "");
    setQty(r.quantity);
    setBudget(r.maxBudgetPaise != null ? String(r.maxBudgetPaise / 100) : "");
    setAccepted(r.acceptableConditions?.length ? r.acceptableConditions : ["new", "new_old_stock"]);
  }

  const open = r.status === "open" || r.status === "quoted";

  function toggleCondition(c: Condition) {
    setAccepted((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }

  async function save() {
    const budgetText = budget.trim();
    const parsedBudget = budgetText ? Math.round(Number(budgetText.replace(/[^0-9.]/g, "")) * 100) : undefined;
    try {
      await update.mutateAsync({
        title: title.trim(),
        description: notes.trim(),
        rawPartNumber: partNumber.trim(),
        brandText: brand.trim(),
        machineInfo: machineInfo.trim(),
        quantity: qty,
        acceptableConditions: accepted,
        ...(parsedBudget !== undefined && Number.isFinite(parsedBudget) ? { maxBudgetPaise: parsedBudget } : {}),
      });
      router.back();
    } catch {
      // Shown below.
    }
  }

  if (!open) {
    return (
      <Screen header={<ScreenHeader title={tr("editRequest.title")} />} style={{ gap: t.spacing.lg }}>
        <Notice tone="warning" title={tr("editRequest.closedTitle")}>
          {tr("editRequest.closedBody")}
        </Notice>
        <Button title={tr("common.back")} variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen scroll header={<ScreenHeader title={tr("editRequest.title")} />} style={{ gap: t.spacing.lg }}>
      <Input label={tr("editRequest.partName")} value={title} onChangeText={setTitle} placeholder={tr("editRequest.partNamePlaceholder")} />
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label={tr("editRequest.partNumber")} value={partNumber} onChangeText={setPartNumber} placeholder={tr("common.optional")} autoCapitalize="characters" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label={tr("editRequest.brand")} value={brand} onChangeText={setBrand} placeholder={tr("common.optional")} />
        </View>
      </View>
      <Input label={tr("editRequest.machineLabel")} value={machineInfo} onChangeText={setMachineInfo} placeholder={tr("common.optional")} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
        <Text variant="label" style={{ flex: 1 }}>
          {tr("editRequest.quantity")}
        </Text>
        <Button title="−" variant="secondary" size="sm" disabled={qty <= 1} onPress={() => setQty(qty - 1)} />
        <Text variant="heading" style={{ minWidth: 32, textAlign: "center" }}>
          {num(qty)}
        </Text>
        <Button title="+" variant="secondary" size="sm" onPress={() => setQty(qty + 1)} />
      </View>
      <Input label={tr("editRequest.maxBudget")} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" placeholder={tr("editRequest.budgetPlaceholder")} />
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">{tr("editRequest.conditionsAccepted")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {conditions.map((c) => (
            <Chip key={c} label={conditionLabel(c)} selected={accepted.includes(c)} onPress={() => toggleCondition(c)} />
          ))}
        </View>
      </View>
      <Input label={tr("editRequest.notesOptional")} value={notes} onChangeText={setNotes} placeholder={tr("editRequest.notesPlaceholder")} multiline style={{ minHeight: 90, textAlignVertical: "top" }} />
      {update.error ? <Notice tone="destructive" title={tr("editRequest.couldntSave")}>{update.error.message}</Notice> : null}
      <Button title={tr("editRequest.saveChanges")} size="lg" loading={update.isPending} disabled={title.trim().length < 2 || accepted.length === 0} onPress={() => void save()} />
    </Screen>
  );
}
