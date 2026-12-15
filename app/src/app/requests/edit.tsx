import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Button, Chip, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { useRequest, useUpdateRequest } from "@/lib/queries";
import { conditionLabels } from "@/lib/format";
import type { Condition } from "@/lib/types";

const conditions = Object.keys(conditionLabels) as Condition[];

/** Buyer edits an open request: title, details, quantity, budget and accepted conditions. */
export default function EditRequestScreen() {
  const t = useAppTheme();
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
      <Screen header={<ScreenHeader title="Edit request" />}>
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );
  }
  if (q.data.view !== "buyer") {
    return (
      <Screen header={<ScreenHeader title="Edit request" />}>
        <ErrorBox error={new Error("Only the buyer can edit this request.")} />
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
      <Screen header={<ScreenHeader title="Edit request" />} style={{ gap: t.spacing.lg }}>
        <Notice tone="warning" title="This request is closed">
          Only open requests can be edited. You can post a new request instead.
        </Notice>
        <Button title="Back" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen scroll header={<ScreenHeader title="Edit request" />} style={{ gap: t.spacing.lg }}>
      <Input label="Part name" value={title} onChangeText={setTitle} placeholder="e.g. Conveyor bearing, 25 mm bore" />
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label="Part number" value={partNumber} onChangeText={setPartNumber} placeholder="Optional" autoCapitalize="characters" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Brand" value={brand} onChangeText={setBrand} placeholder="Optional" />
        </View>
      </View>
      <Input label="Machine / where it's used" value={machineInfo} onChangeText={setMachineInfo} placeholder="Optional" />
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
        <Text variant="label" style={{ flex: 1 }}>
          Quantity
        </Text>
        <Button title="−" variant="secondary" size="sm" disabled={qty <= 1} onPress={() => setQty(qty - 1)} />
        <Text variant="heading" style={{ minWidth: 32, textAlign: "center" }}>
          {qty}
        </Text>
        <Button title="+" variant="secondary" size="sm" onPress={() => setQty(qty + 1)} />
      </View>
      <Input label="Max budget per unit (₹, optional)" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" placeholder="Leave blank for no limit" />
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Conditions accepted</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {conditions.map((c) => (
            <Chip key={c} label={conditionLabels[c] ?? c} selected={accepted.includes(c)} onPress={() => toggleCondition(c)} />
          ))}
        </View>
      </View>
      <Input label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="Machine, size, equivalent OK…" multiline style={{ minHeight: 90, textAlignVertical: "top" }} />
      {update.error ? <Notice tone="destructive" title="Couldn't save request">{update.error.message}</Notice> : null}
      <Button title="Save changes" size="lg" loading={update.isPending} disabled={title.trim().length < 2 || accepted.length === 0} onPress={() => void save()} />
    </Screen>
  );
}
