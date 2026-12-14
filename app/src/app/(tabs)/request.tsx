import { useViewer } from "@/lib/session";
import { SignInPrompt } from "@/components/shop/catalog";
import { SafeAreaView } from "react-native-safe-area-context";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Button, Chip, Input, Notice, Screen, Switch, Text } from "@/components/ui";
import { useCreateRequest } from "@/lib/queries";
import { urgencyLabels, type Urgency } from "@/lib/format";

const urgencyHints: Record<Urgency, string> = {
  line_down: "Alerts sellers within 30 km right away",
  urgent: "Within 24 hours",
  planned: "No rush, wider search",
};

/** One screen, one required field. Everything else helps matching but is optional. */
function NewRequestScreen() {
  const t = useAppTheme();
  const p = useLocalSearchParams<{ title?: string; partNumber?: string; urgency?: Urgency }>();
  const [title, setTitle] = useState("");
  const [partNumber, setPartNumber] = useState("");
  const [brand, setBrand] = useState("");
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<Urgency>("urgent");
  const [notes, setNotes] = useState("");
  const [equivalents, setEquivalents] = useState(true);
  const create = useCreateRequest();

  // Prefill from Home/Search links; adjust during render when params change.
  const sig = `${p.title}|${p.partNumber}|${p.urgency}`;
  const [lastSig, setLastSig] = useState("");
  if (sig !== lastSig) {
    setLastSig(sig);
    if (p.title) setTitle(p.title);
    if (p.partNumber) setPartNumber(p.partNumber);
    if (p.urgency && p.urgency in urgencyLabels) setUrgency(p.urgency);
  }

  async function submit() {
    const res = await create.mutateAsync({
      title: title.trim(),
      rawPartNumber: partNumber.trim() || undefined,
      brandText: brand.trim() || undefined,
      quantity: qty,
      urgency,
      description: notes.trim() || undefined,
      acceptEquivalents: equivalents,
    });
    setTitle("");
    setPartNumber("");
    setBrand("");
    setNotes("");
    setQty(1);
    router.push(`/requests/${res.request.id}`);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen scroll style={{ gap: t.spacing.lg }}>
        <View style={{ gap: t.spacing.xs }}>
          <Text variant="title">What part do you need?</Text>
          <Text color="muted">Nearby sellers get alerted and send you offers.</Text>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <Text variant="label">How urgent?</Text>
          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
            {(Object.keys(urgencyLabels) as Urgency[]).map((u) => (
              <Chip key={u} label={urgencyLabels[u]} selected={urgency === u} onPress={() => setUrgency(u)} />
            ))}
          </View>
          <Text variant="caption" color="muted">
            {urgencyHints[urgency]}
          </Text>
        </View>

        <Input label="Part name" value={title} onChangeText={setTitle} placeholder="e.g. Conveyor bearing, 25 mm bore" />
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input label="Part number" value={partNumber} onChangeText={setPartNumber} placeholder="Optional" autoCapitalize="characters" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Brand" value={brand} onChangeText={setBrand} placeholder="Optional" />
          </View>
        </View>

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

        <Input label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="Machine, size, equivalent OK…" multiline style={{ minHeight: 80, textAlignVertical: "top" }} />

        <Switch checked={equivalents} onCheckedChange={setEquivalents}>
          <Switch.Content>
            <Switch.Label>Equivalent part OK</Switch.Label>
            <Switch.Description>Other brands with the same spec (e.g. FAG for SKF). More offers, faster.</Switch.Description>
          </Switch.Content>
          <Switch.Track>
            <Switch.Thumb />
          </Switch.Track>
        </Switch>

        {create.error && <Notice tone="destructive" title="Couldn't send request">{create.error.message}</Notice>}
        <Button title={urgency === "line_down" ? "Alert sellers now" : "Send request"} size="lg" loading={create.isPending} disabled={title.trim().length < 2} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

export default function NewRequest() {
  const viewer = useViewer();
  const t = useAppTheme();
  if (viewer.ready) return <NewRequestScreen />;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <SignInPrompt icon="add" title="Can't find a part?" body="Sign in and post a request. Every seller nearby who deals in it gets alerted and sends you an offer." />
    </SafeAreaView>
  );
}
