import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, Input, Notice, Screen, ScreenHeader, Switch, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { useRequest, useSubmitQuote, type QuoteBody } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { conditionLabels, rupees, urgencyLabels } from "@/lib/format";
import type { Condition, PartRequest } from "@/lib/types";

const conditions = Object.keys(conditionLabels) as Condition[];

const gstRates = [0, 5, 12, 18, 28] as const;

const paymentTerms = [
  ["advance", "Advance"],
  ["cash_on_delivery", "Cash on delivery"],
  ["upi_on_delivery", "UPI on delivery"],
  ["credit_7", "Credit 7 days"],
  ["credit_15", "Credit 15 days"],
  ["credit_30", "Credit 30 days"],
] as const;

type PaymentTerms = (typeof paymentTerms)[number][0];
type FulfilmentMode = QuoteBody["fulfilmentMode"];

const etaPresets = [30, 60, 120, 240, 1440] as const;
const validityPresets = [12, 24, 48, 72, 168] as const;

/** Supplier's offer form for an incoming request. */
export default function QuoteScreen() {
  const t = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRequest(id);
  const viewer = useViewer();
  const submit = useSubmitQuote(id);

  if (q.isPending) {
    return (
      <Screen style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  }
  if (q.error) {
    return (
      <Screen header={<ScreenHeader title="Send a quote" />}>
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }
  if (q.data.view !== "supplier") {
    return (
      <Screen header={<ScreenHeader title="Send a quote" />}>
        <Notice tone="warning" title="You can't quote your own request">
          Only suppliers who received this request can send an offer. Post your own request instead.
        </Notice>
      </Screen>
    );
  }

  return (
    <QuoteForm
      id={id}
      r={q.data.request}
      existingQuote={q.data.myQuote}
      verificationStatus={viewer.business?.verificationStatus ?? "pending"}
      submit={submit}
      t={t}
    />
  );
}

function QuoteForm({
  id,
  r,
  existingQuote,
  verificationStatus,
  submit,
  t,
}: {
  id: string;
  r: PartRequest;
  existingQuote: { status: string } | null;
  verificationStatus: string | null;
  submit: ReturnType<typeof useSubmitQuote>;
  t: ReturnType<typeof useAppTheme>;
}) {
  const acceptable = (r.acceptableConditions?.length ? r.acceptableConditions : conditions) as Condition[];
  const defaultCondition = acceptable[0] ?? "new";
  const pref = r.deliveryPreference ?? "either";
  const modes: FulfilmentMode[] = [
    ...(pref !== "delivery" ? (["pickup"] as const) : []),
    ...(pref !== "pickup" ? (["seller_delivery", "third_party_courier"] as const) : []),
  ];
  const defaultMode: FulfilmentMode = modes.includes("pickup") ? "pickup" : modes[0] ?? "third_party_courier";

  const [partDescription, setPartDescription] = useState(r.title);
  const [partNumber, setPartNumber] = useState(r.rawPartNumber ?? "");
  const [brandText, setBrandText] = useState(r.brandText ?? "");
  const [isEquivalent, setIsEquivalent] = useState(false);
  const [condition, setCondition] = useState<Condition>(defaultCondition);
  const [qty, setQty] = useState(r.quantity);
  const [price, setPrice] = useState("");
  const [gst, setGst] = useState<number>(18);
  const [hsn, setHsn] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");
  const [mode, setMode] = useState<FulfilmentMode>(defaultMode);
  const [etaMinutes, setEtaMinutes] = useState(60);
  const [etaText, setEtaText] = useState("60");
  const [warranty, setWarranty] = useState("");
  const [terms, setTerms] = useState<PaymentTerms | undefined>(undefined);
  const [notes, setNotes] = useState("");
  const [validForHours, setValidForHours] = useState(24);
  const [formError, setFormError] = useState<string | null>(null);

  const open = r.status === "open" || r.status === "quoted";
  const quoted = existingQuote?.status === "submitted";
  const blocked = !open || quoted;
  const verified = verificationStatus === "verified";

  function setEtaFromText(text: string) {
    setEtaText(text);
    const n = Number(text.replace(/[^0-9]/g, ""));
    if (Number.isFinite(n) && n >= 0) setEtaMinutes(Math.min(Math.round(n), 60 * 24 * 30));
  }

  async function send() {
    setFormError(null);
    const priceNumber = Number(price.replace(/[^0-9.]/g, ""));
    if (!price.trim() || !Number.isFinite(priceNumber) || priceNumber <= 0) {
      setFormError("Enter a price per unit in ₹.");
      return;
    }
    if (!Number.isFinite(etaMinutes) || etaMinutes < 0) {
      setFormError("Enter how soon you can have it ready (in minutes).");
      return;
    }
    if (hsn.trim() && !/^[0-9]{4,8}$/.test(hsn.trim())) {
      setFormError("HSN code must be 4 to 8 digits.");
      return;
    }
    const deliveryNumber = deliveryFee.trim() ? Number(deliveryFee.replace(/[^0-9.]/g, "")) : 0;
    if (!Number.isFinite(deliveryNumber) || deliveryNumber < 0) {
      setFormError("Enter a valid delivery fee.");
      return;
    }
    const warrantyNumber = warranty.trim() ? Number(warranty.replace(/[^0-9]/g, "")) : undefined;
    if (warrantyNumber !== undefined && (!Number.isFinite(warrantyNumber) || warrantyNumber < 0 || warrantyNumber > 3650)) {
      setFormError("Warranty must be between 0 and 3650 days.");
      return;
    }
    if (partDescription.trim().length < 2) {
      setFormError("Describe the part you're offering.");
      return;
    }
    if (qty < 1 || qty > r.quantity) {
      setFormError(`You can offer between 1 and ${r.quantity} ${r.unit}${r.quantity === 1 ? "" : "s"}.`);
      return;
    }

    const body: QuoteBody = {
      partDescription: partDescription.trim(),
      partNumber: partNumber.trim() || undefined,
      brandText: brandText.trim() || undefined,
      isEquivalent: r.acceptEquivalents === false ? false : isEquivalent,
      condition,
      quantity: qty,
      unitPricePaise: Math.round(priceNumber * 100),
      gstRatePercent: gst,
      hsnCode: hsn.trim() || undefined,
      deliveryFeePaise: Math.round(deliveryNumber * 100),
      fulfilmentMode: mode,
      etaMinutes,
      warrantyDays: warrantyNumber,
      paymentTerms: terms,
      notes: notes.trim() || undefined,
      validForHours,
    };
    try {
      await submit.mutateAsync(body);
      router.back();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Couldn't send your quote. Try again.");
    }
  }

  return (
    <Screen scroll header={<ScreenHeader title="Send a quote" />} style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.xs }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.xs, alignItems: "center" }}>
          <Badge label={urgencyLabels[r.urgency]} tone={r.urgency === "line_down" ? "danger" : r.urgency === "urgent" ? "warning" : "default"} />
          <Badge label={r.status} tone={open ? "accent" : "default"} />
        </View>
        <Text variant="heading">{r.title}</Text>
        <Text color="muted">
          {[`Buyer needs ${r.quantity} ${r.unit}`, r.rawPartNumber, r.brandText].filter(Boolean).join(" · ")}
        </Text>
        <Text variant="caption" color="muted">
          {r.acceptEquivalents === false ? "Exact part only" : "Equivalent part OK"}
          {r.maxBudgetPaise != null ? " · Budget stated" : ""}
        </Text>
      </Card>

      {!verified && (
        <Notice tone="warning" title="Verification needed to quote">
          Your business must be KYB-verified before you can send offers. Finish verification from Account → Business profile.
        </Notice>
      )}

      {blocked && (
        <Notice tone="warning" title={quoted ? "You already have a live offer" : "This request is closed"}>
          {quoted ? "Withdraw your existing offer first if you want to send a new one." : "It is no longer accepting quotes."}
        </Notice>
      )}

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Condition offered</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {acceptable.map((c) => (
            <Chip key={c} label={conditionLabels[c] ?? c} selected={condition === c} onPress={() => setCondition(c)} />
          ))}
        </View>
        <Text variant="caption" color="muted">
          The buyer only accepts these conditions.
        </Text>
      </View>

      {r.acceptEquivalents !== false && (
        <Switch checked={isEquivalent} onCheckedChange={setIsEquivalent}>
          <Switch.Content>
            <Switch.Label>Equivalent part</Switch.Label>
            <Switch.Description>Another brand with the same spec. Mention your brand below.</Switch.Description>
          </Switch.Content>
          <Switch.Track>
            <Switch.Thumb />
          </Switch.Track>
        </Switch>
      )}

      <Input label="What you're offering" value={partDescription} onChangeText={setPartDescription} placeholder="e.g. SKF 6205 bearing" />
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label="Part number" value={partNumber} onChangeText={setPartNumber} placeholder="Optional" autoCapitalize="characters" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Brand" value={brandText} onChangeText={setBrandText} placeholder="Optional" />
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
        <Text variant="label" style={{ flex: 1 }}>
          Quantity (max {r.quantity})
        </Text>
        <Button title="−" variant="secondary" size="sm" disabled={qty <= 1 || blocked} onPress={() => setQty(Math.max(1, qty - 1))} />
        <Text variant="heading" style={{ minWidth: 32, textAlign: "center" }}>
          {qty}
        </Text>
        <Button title="+" variant="secondary" size="sm" disabled={qty >= r.quantity || blocked} onPress={() => setQty(Math.min(r.quantity, qty + 1))} />
      </View>

      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label="Price per unit (₹)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="e.g. 1250" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Delivery fee (₹)" value={deliveryFee} onChangeText={setDeliveryFee} keyboardType="decimal-pad" placeholder="0 if pickup" />
        </View>
      </View>
      {price.trim() !== "" && Number.isFinite(Number(price.replace(/[^0-9.]/g, ""))) && (
        <Text variant="caption" color="muted">
          {rupees(Math.round(Number(price.replace(/[^0-9.]/g, "")) * 100))} per {r.unit} + {gst}% GST
        </Text>
      )}

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">GST rate</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {gstRates.map((rate) => (
            <Chip key={rate} label={`${rate}%`} selected={gst === rate} onPress={() => setGst(rate)} />
          ))}
        </View>
      </View>

      <Input label="HSN code (optional)" value={hsn} onChangeText={setHsn} keyboardType="number-pad" placeholder="4–8 digits" />

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">How will the buyer get it?</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {modes.map((m) => (
            <Chip
              key={m}
              label={m === "pickup" ? "Pickup" : m === "seller_delivery" ? "You deliver" : "Courier"}
              selected={mode === m}
              onPress={() => setMode(m)}
            />
          ))}
        </View>
        <Text variant="caption" color="muted">
          {pref === "pickup" ? "Buyer will pick it up." : pref === "delivery" ? "Buyer needs delivery." : "Buyer accepts pickup or delivery."}
        </Text>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <Input label="Ready in (minutes)" value={etaText} onChangeText={setEtaFromText} keyboardType="number-pad" placeholder="e.g. 60" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {etaPresets.map((m) => (
            <Chip
              key={m}
              label={m < 60 ? `${m} min` : m < 1440 ? `${m / 60} h` : "1 day"}
              selected={etaMinutes === m}
              onPress={() => {
                setEtaMinutes(m);
                setEtaText(String(m));
              }}
            />
          ))}
        </View>
      </View>

      <Input label="Warranty (days, optional)" value={warranty} onChangeText={setWarranty} keyboardType="number-pad" placeholder="e.g. 30" />

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Payment terms (optional)</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {paymentTerms.map(([value, text]) => (
            <Chip key={value} label={text} selected={terms === value} onPress={() => setTerms(terms === value ? undefined : value)} />
          ))}
        </View>
        <Text variant="caption" color="muted">
          {terms ? "Tap again to use your business default." : "Using your business default."}
        </Text>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Offer valid for</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {validityPresets.map((h) => (
            <Chip
              key={h}
              label={h < 24 ? `${h} h` : h === 168 ? "7 days" : `${h / 24} day${h === 24 ? "" : "s"}`}
              selected={validForHours === h}
              onPress={() => setValidForHours(h)}
            />
          ))}
        </View>
      </View>

      <Input label="Notes for the buyer (optional)" value={notes} onChangeText={setNotes} placeholder="Brand, warranty details, pickup location…" multiline style={{ minHeight: 80, textAlignVertical: "top" }} />

      {formError ? <Notice tone="destructive" title="Couldn't send quote">{formError}</Notice> : null}
      {submit.error && !formError ? <Notice tone="destructive" title="Couldn't send quote">{submit.error.message}</Notice> : null}

      <Button title="Send quote" size="lg" loading={submit.isPending} disabled={blocked || !verified || partDescription.trim().length < 2} onPress={() => void send()} />
    </Screen>
  );
}
