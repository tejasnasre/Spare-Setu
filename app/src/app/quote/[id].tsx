import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, Input, Notice, Screen, ScreenHeader, Switch, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { useRequest, useSubmitQuote, type QuoteBody } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { roleCan } from "@/lib/permissions";
import { conditionKeys, conditionLabel, num, requestStatusLabel, rupees, unitFor, unitLabel, urgencyLabel } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import type { Condition, PartRequest } from "@/lib/types";

const conditions = conditionKeys as unknown as Condition[];

const gstRates = [0, 5, 12, 18, 28] as const;

const paymentTerms = [
  ["advance", "quote.termsAdvance"],
  ["cash_on_delivery", "quote.termsCashOnDelivery"],
  ["upi_on_delivery", "quote.termsUpiOnDelivery"],
  ["credit_7", "quote.termsCredit7"],
  ["credit_15", "quote.termsCredit15"],
  ["credit_30", "quote.termsCredit30"],
] as const;

type PaymentTerms = (typeof paymentTerms)[number][0];
type FulfilmentMode = QuoteBody["fulfilmentMode"];

const etaPresets = [30, 60, 120, 240, 1440] as const;
const validityPresets = [12, 24, 48, 72, 168] as const;

/** Supplier's offer form for an incoming request. */
export default function QuoteScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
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
      <Screen header={<ScreenHeader title={tr("quote.title")} />}>
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }
  if (q.data.view !== "supplier") {
    return (
      <Screen header={<ScreenHeader title={tr("quote.title")} />}>
        <Notice tone="warning" title={tr("quote.cantQuoteOwn")}>
          {tr("quote.cantQuoteOwnBody")}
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
  const tr = useTranslation();
  const viewer = useViewer();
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
  const privateMode = !!viewer.business?.privateMode;

  function setEtaFromText(text: string) {
    setEtaText(text);
    const n = Number(text.replace(/[^0-9]/g, ""));
    if (Number.isFinite(n) && n >= 0) setEtaMinutes(Math.min(Math.round(n), 60 * 24 * 30));
  }

  async function send() {
    setFormError(null);
    const priceNumber = Number(price.replace(/[^0-9.]/g, ""));
    if (!price.trim() || !Number.isFinite(priceNumber) || priceNumber <= 0) {
      setFormError(tr("quote.errPrice"));
      return;
    }
    if (!Number.isFinite(etaMinutes) || etaMinutes < 0) {
      setFormError(tr("quote.errEta"));
      return;
    }
    if (hsn.trim() && !/^[0-9]{4,8}$/.test(hsn.trim())) {
      setFormError(tr("quote.errHsn"));
      return;
    }
    const deliveryNumber = deliveryFee.trim() ? Number(deliveryFee.replace(/[^0-9.]/g, "")) : 0;
    if (!Number.isFinite(deliveryNumber) || deliveryNumber < 0) {
      setFormError(tr("quote.errDeliveryFee"));
      return;
    }
    const warrantyNumber = warranty.trim() ? Number(warranty.replace(/[^0-9]/g, "")) : undefined;
    if (warrantyNumber !== undefined && (!Number.isFinite(warrantyNumber) || warrantyNumber < 0 || warrantyNumber > 3650)) {
      setFormError(tr("quote.errWarranty"));
      return;
    }
    if (partDescription.trim().length < 2) {
      setFormError(tr("quote.errPartDescription"));
      return;
    }
    if (qty < 1 || qty > r.quantity) {
      setFormError(tr(r.quantity === 1 ? "quote.errQuantity_one" : "quote.errQuantity_other", { max: num(r.quantity), unit: r.unit }));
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
      setFormError(e instanceof Error ? e.message : tr("quote.errSendFailed"));
    }
  }

  return (
    <Screen scroll header={<ScreenHeader title={tr("quote.title")} />} style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.xs }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.xs, alignItems: "center" }}>
          <Badge label={urgencyLabel(r.urgency)} tone={r.urgency === "line_down" ? "danger" : r.urgency === "urgent" ? "warning" : "default"} />
          <Badge label={requestStatusLabel(r.status)} tone={open ? "accent" : "default"} />
        </View>
        <Text variant="heading">{r.title}</Text>
        <Text color="muted">
          {[tr("quote.buyerNeeds", { quantity: num(r.quantity), unit: unitFor(r.quantity, r.unit) }), r.rawPartNumber, r.brandText].filter(Boolean).join(" · ")}
        </Text>
        <Text variant="caption" color="muted">
          {r.acceptEquivalents === false ? tr("requestDetail.exactPartOnly") : tr("requestDetail.equivalentPartOk")}
          {r.maxBudgetPaise != null ? tr("quote.budgetStated") : ""}
        </Text>
      </Card>

      {privateMode && !blocked && <Notice title={tr("privacy.offerTitle")}>{tr("privacy.offerBody")}</Notice>}

      {!verified && (
        <Notice tone="warning" title={tr("quote.verificationNeededTitle")}>
          {tr("quote.verificationNeededBody")}
        </Notice>
      )}

      {blocked && (
        <Notice tone="warning" title={quoted ? tr("quote.alreadyLiveOffer") : tr("quote.requestClosed")}>
          {quoted ? tr("quote.alreadyLiveBody") : tr("quote.closedBody")}
        </Notice>
      )}

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">{tr("quote.conditionOffered")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {acceptable.map((c) => (
            <Chip key={c} label={conditionLabel(c)} selected={condition === c} onPress={() => setCondition(c)} />
          ))}
        </View>
        <Text variant="caption" color="muted">
          {tr("quote.conditionsHint")}
        </Text>
      </View>

      {r.acceptEquivalents !== false && (
        <Switch checked={isEquivalent} onCheckedChange={setIsEquivalent}>
          <Switch.Content>
            <Switch.Label>{tr("quote.equivalentPart")}</Switch.Label>
            <Switch.Description>{tr("quote.equivalentPartDesc")}</Switch.Description>
          </Switch.Content>
          <Switch.Track>
            <Switch.Thumb />
          </Switch.Track>
        </Switch>
      )}

      <Input label={tr("quote.whatOffering")} value={partDescription} onChangeText={setPartDescription} placeholder={tr("quote.whatOfferingPlaceholder")} />
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label={tr("quote.partNumber")} value={partNumber} onChangeText={setPartNumber} placeholder={tr("common.optional")} autoCapitalize="characters" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label={tr("quote.brand")} value={brandText} onChangeText={setBrandText} placeholder={tr("common.optional")} />
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
        <Text variant="label" style={{ flex: 1 }}>
          {tr("quote.quantityMax", { max: num(r.quantity) })}
        </Text>
        <Button title="−" variant="secondary" size="sm" disabled={qty <= 1 || blocked} onPress={() => setQty(Math.max(1, qty - 1))} />
        <Text variant="heading" style={{ minWidth: 32, textAlign: "center" }}>
          {num(qty)}
        </Text>
        <Button title="+" variant="secondary" size="sm" disabled={qty >= r.quantity || blocked} onPress={() => setQty(Math.min(r.quantity, qty + 1))} />
      </View>

      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label={tr("quote.pricePerUnit")} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={tr("quote.priceExample")} />
        </View>
        <View style={{ flex: 1 }}>
          <Input label={tr("quote.deliveryFee")} value={deliveryFee} onChangeText={setDeliveryFee} keyboardType="decimal-pad" placeholder={tr("quote.deliveryFeePlaceholder")} />
        </View>
      </View>
      {price.trim() !== "" && Number.isFinite(Number(price.replace(/[^0-9.]/g, ""))) && (
        <Text variant="caption" color="muted">
          {tr("quote.priceSummary", { price: rupees(Math.round(Number(price.replace(/[^0-9.]/g, "")) * 100)), unit: unitLabel(r.unit), rate: num(gst) })}
        </Text>
      )}

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">{tr("quote.gstRate")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {gstRates.map((rate) => (
            <Chip key={rate} label={`${num(rate)}%`} selected={gst === rate} onPress={() => setGst(rate)} />
          ))}
        </View>
      </View>

      <Input label={tr("quote.hsnOptional")} value={hsn} onChangeText={setHsn} keyboardType="number-pad" placeholder={tr("quote.hsnPlaceholder")} />

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">{tr("quote.howGetIt")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {modes.map((m) => (
            <Chip
              key={m}
              label={m === "pickup" ? tr("quote.modePickup") : m === "seller_delivery" ? tr("quote.modeYouDeliver") : tr("quote.modeCourier")}
              selected={mode === m}
              onPress={() => setMode(m)}
            />
          ))}
        </View>
        <Text variant="caption" color="muted">
          {pref === "pickup" ? tr("quote.buyerWillPickup") : pref === "delivery" ? tr("quote.buyerNeedsDelivery") : tr("quote.buyerAcceptsEither")}
        </Text>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <Input label={tr("quote.readyInMinutes")} value={etaText} onChangeText={setEtaFromText} keyboardType="number-pad" placeholder={tr("quote.etaExample")} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {etaPresets.map((m) => (
            <Chip
              key={m}
              label={m < 60 ? tr("quote.etaMinutesLabel", { count: num(m) }) : m < 1440 ? tr("quote.etaHoursLabel", { count: num(m / 60) }) : tr("quote.etaOneDay")}
              selected={etaMinutes === m}
              onPress={() => {
                setEtaMinutes(m);
                setEtaText(String(m));
              }}
            />
          ))}
        </View>
      </View>

      <Input label={tr("quote.warrantyDaysOptional")} value={warranty} onChangeText={setWarranty} keyboardType="number-pad" placeholder={tr("quote.warrantyExample")} />

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">{tr("quote.paymentTermsOptional")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {paymentTerms.map(([value, text]) => (
            <Chip key={value} label={tr(text as TranslationKey)} selected={terms === value} onPress={() => setTerms(terms === value ? undefined : value)} />
          ))}
        </View>
        <Text variant="caption" color="muted">
          {terms ? tr("quote.termsTapAgain") : tr("quote.termsUsingDefault")}
        </Text>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">{tr("quote.offerValidFor")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {validityPresets.map((h) => (
            <Chip
              key={h}
              label={h < 24 ? tr("quote.validityHours", { count: num(h) }) : h === 168 ? tr("quote.validitySevenDays") : tr(h === 24 ? "quote.validityDays_one" : "quote.validityDays_other", { count: num(h / 24) })}
              selected={validForHours === h}
              onPress={() => setValidForHours(h)}
            />
          ))}
        </View>
      </View>

      <Input label={tr("quote.notesOptional")} value={notes} onChangeText={setNotes} placeholder={tr(privateMode ? "privacy.offerNotes" : "quote.notesPlaceholder")} multiline style={{ minHeight: 80, textAlignVertical: "top" }} />

      {formError ? <Notice tone="destructive" title={tr("quote.couldntSendQuote")}>{formError}</Notice> : null}
      {submit.error && !formError ? <Notice tone="destructive" title={tr("quote.couldntSendQuote")}>{submit.error.message}</Notice> : null}

      <Button title={tr("quote.sendQuote")} size="lg" loading={submit.isPending} disabled={blocked || !verified || !roleCan(viewer.business?.role, { quote: ["create"] }) || partDescription.trim().length < 2} onPress={() => void send()} />
    </Screen>
  );
}
