import { useState } from "react";
import { Pressable, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { authClient, signOut, useSession } from "@/lib/auth-client";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { useLocation } from "@/lib/location";
import { isPlaceholderEmail, realEmail, userMobile } from "@/lib/identity";
import { useAppTheme } from "@/theme";
import { Button, Card, Chip, ConfirmDialog, Icon, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { useTranslation, type TranslationKey } from "@/lib/i18n";

const types = [
  ["manufacturer", "onboarding.typeManufacturer"],
  ["dealer", "onboarding.typeDealer"],
  ["distributor", "onboarding.typeDistributor"],
  ["repair_shop", "onboarding.typeRepairShop"],
] as const;

const constitutions = [
  ["proprietorship", "onboarding.constitutionProprietorship"],
  ["partnership", "onboarding.constitutionPartnership"],
  ["llp", "onboarding.constitutionLlp"],
  ["private_limited", "onboarding.constitutionPrivateLimited"],
] as const;

const intents = [
  ["buy", "onboarding.intentBuy"],
  ["sell", "onboarding.intentSell"],
  ["both", "onboarding.intentBoth"],
] as const;

const steps: { title: TranslationKey; hint: TranslationKey }[] = [
  { title: "onboarding.stepBasicsTitle", hint: "onboarding.stepBasicsHint" },
  { title: "onboarding.stepBusinessTitle", hint: "onboarding.stepBusinessHint" },
  { title: "onboarding.stepContactTitle", hint: "onboarding.stepContactHint" },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const PINCODE_RE = /^[1-9]\d{5}$/;

/**
 * Minimum KYB to start: who you are, where you are, how to reach you.
 * Split into three short steps so the form does not feel like a wall of fields.
 * GSTIN is optional here (checked server-side); documents come later from Account.
 */
export default function Onboarding() {
  const t = useAppTheme();
  const tr = useTranslation();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const loc = useLocation();
  const [step, setStep] = useState(0);
  const phoneAccount = isPlaceholderEmail(session?.user.email);
  const [f, setF] = useState({
    name: phoneAccount ? "" : (session?.user.name ?? ""),
    businessType: "manufacturer" as string,
    constitution: "proprietorship" as string,
    legalName: "",
    gstin: "",
    addressLine1: "",
    city: "Nagpur",
    pincode: "",
    contactPhone: userMobile(session?.user),
    contactEmail: realEmail(session?.user.email),
  });
  const [intent, setIntent] = useState<"buy" | "sell" | "both">("both");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const coords = loc.location?.coords;
  const gstin = f.gstin.trim().toUpperCase();
  const gstinOk = gstin.length === 0 || GSTIN_RE.test(gstin);
  const pincodeOk = PINCODE_RE.test(f.pincode);
  const emailOk = EMAIL_RE.test(f.contactEmail.trim());
  const phoneOk = f.contactPhone.replace(/\D/g, "").length >= 10;
  const stepValid = [
    true,
    f.legalName.trim().length > 1 && f.addressLine1.trim().length > 1 && f.city.trim().length > 1 && pincodeOk && gstinOk,
    f.name.trim().length > 1 && phoneOk && emailOk && !!coords,
  ];
  const lastStep = step === steps.length - 1;
  const canContinue = lastStep ? stepValid.every(Boolean) : stepValid[step];

  function next() {
    if (!canContinue) return;
    if (lastStep) return void submit();
    setError(null);
    setStep((s) => s + 1);
  }

  async function submit() {
    if (!coords) return;
    setBusy(true);
    setError(null);
    try {
      const name = f.name.trim();
      if (name && name !== session?.user.name) {
        const updated = await authClient.updateUser({ name });
        if (updated.error) throw new Error(updated.error.message ?? tr("onboarding.couldNotRegister"));
      }
      const res = await api<{ id?: string; organization?: { id: string } }>("/v1/businesses", {
        body: {
          businessType: f.businessType,
          constitution: f.constitution,
          legalName: f.legalName.trim(),
          gstin: gstin || undefined,
          addressLine1: f.addressLine1.trim(),
          city: f.city.trim(),
          district: f.city.trim(),
          pincode: f.pincode,
          contactPhone: f.contactPhone.trim(),
          contactEmail: f.contactEmail.trim(),
          stateCode: gstin ? undefined : "27", // Maharashtra; derived from GSTIN when present
          lat: coords.latitude,
          lng: coords.longitude,
          acceptsRequests: intent !== "buy",
          acceptTerms: true,
        },
      });
      const orgId = res.organization?.id ?? res.id;
      if (orgId) await authClient.organization.setActive({ organizationId: orgId });
      await qc.invalidateQueries({ queryKey: keys.businesses });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("onboarding.couldNotRegister"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Screen
        key={step}
        scroll
        keyboard
        header={
          <ScreenHeader
            title={tr("onboarding.title")}
            showBack={false}
            right={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("account.signOut")}
                hitSlop={12}
                onPress={() => setConfirmSignOut(true)}
                style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="logout" size={20} color="muted" />
              </Pressable>
            }
          />
        }
        style={{ gap: t.spacing.xl }}
      >
        <View style={{ gap: t.spacing.sm }}>
          <View style={{ flexDirection: "row", gap: t.spacing.xs }}>
            {steps.map((_, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: t.radius.full,
                  backgroundColor: i <= step ? t.colors.accent : t.colors.fieldBackground,
                }}
              />
            ))}
          </View>
          <Text variant="caption" color="muted">
            {tr("onboarding.stepOf", { step: step + 1, total: steps.length })}
          </Text>
        </View>

        <View style={{ gap: t.spacing.xs }}>
          <Text variant="title">{tr(steps[step].title)}</Text>
          <Text color="muted">{tr(steps[step].hint)}</Text>
        </View>

        {step === 0 ? (
          <View style={{ gap: t.spacing.xl }}>
            <View style={{ gap: t.spacing.sm }}>
              <Text variant="label">{tr("onboarding.iWantTo")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
                {intents.map(([v, l]) => (
                  <Chip key={v} label={tr(l as TranslationKey)} selected={intent === v} onPress={() => setIntent(v)} />
                ))}
              </View>
              <Text variant="caption" color="muted">
                {intent === "buy" ? tr("onboarding.intentBuyHint") : tr("onboarding.intentSellHint")}
              </Text>
            </View>
            <View style={{ gap: t.spacing.sm }}>
              <Text variant="label">{tr("onboarding.youAreA")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
                {types.map(([v, l]) => (
                  <Chip key={v} label={tr(l as TranslationKey)} selected={f.businessType === v} onPress={() => set("businessType")(v)} />
                ))}
              </View>
            </View>
            <View style={{ gap: t.spacing.sm }}>
              <Text variant="label">{tr("onboarding.businessType")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
                {constitutions.map(([v, l]) => (
                  <Chip key={v} label={tr(l as TranslationKey)} selected={f.constitution === v} onPress={() => set("constitution")(v)} />
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {step === 1 ? (
          <View style={{ gap: t.spacing.lg }}>
            <Input
              label={tr("onboarding.businessLegalName")}
              value={f.legalName}
              onChangeText={set("legalName")}
              placeholder={tr("onboarding.businessLegalNamePlaceholder")}
              autoCapitalize="words"
            />
            <View style={{ gap: t.spacing.xs }}>
              <Input
                label={tr("onboarding.gstinOptional")}
                value={f.gstin}
                onChangeText={(v) => set("gstin")(v.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={15}
                placeholder="27ABCDE1234F1Z5"
                error={gstin.length === 15 && !gstinOk ? tr("onboarding.gstinInvalid") : undefined}
              />
              <Text variant="caption" color="muted">
                {tr("onboarding.gstinHint")}
              </Text>
            </View>
            <Input
              label={tr("onboarding.address")}
              value={f.addressLine1}
              onChangeText={set("addressLine1")}
              placeholder={tr("onboarding.addressPlaceholder")}
            />
            <View style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "flex-start" }}>
              <View style={{ flex: 1 }}>
                <Input label={tr("onboarding.city")} value={f.city} onChangeText={set("city")} />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label={tr("onboarding.pincode")}
                  value={f.pincode}
                  onChangeText={set("pincode")}
                  keyboardType="number-pad"
                  maxLength={6}
                  error={f.pincode.length === 6 && !pincodeOk ? tr("onboarding.pincodeInvalid") : undefined}
                />
              </View>
            </View>
          </View>
        ) : null}

        {step === 2 ? (
          <View style={{ gap: t.spacing.lg }}>
            <Input label={tr("onboarding.yourName")} value={f.name} onChangeText={set("name")} autoComplete="name" autoCapitalize="words" />
            <Input label={tr("onboarding.phone")} value={f.contactPhone} onChangeText={set("contactPhone")} keyboardType="phone-pad" placeholder="98xxxxxxxx" />
            <Input
              label={tr("onboarding.businessEmail")}
              value={f.contactEmail}
              onChangeText={set("contactEmail")}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
            />
            <Card style={{ gap: t.spacing.md }}>
              <View style={{ flexDirection: "row", gap: t.spacing.md, alignItems: "center" }}>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: t.radius.md,
                    backgroundColor: t.colors.default,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="pin" size={18} color={coords ? "accent" : "muted"} />
                </View>
                <Text style={{ flex: 1 }} color={coords ? "foreground" : "muted"}>
                  {coords
                    ? loc.area
                      ? tr("onboarding.locationSetAt", { place: loc.area })
                      : tr("onboarding.locationSet")
                    : loc.status === "denied"
                      ? tr("onboarding.locationNeeded")
                      : tr("onboarding.gettingLocation")}
                </Text>
              </View>
              {(loc.status === "denied" || loc.status === "error") && (
                <Button title={tr("onboarding.allowLocation")} size="sm" variant="secondary" onPress={loc.request} />
              )}
            </Card>
            <Text variant="caption" color="muted">
              {tr("onboarding.termsCaption")}
            </Text>
          </View>
        ) : null}

        {error ? (
          <Notice tone="destructive" title={tr("onboarding.couldntRegister")}>
            {error}
          </Notice>
        ) : null}

        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          {step > 0 ? (
            <Button
              title={tr("onboarding.back")}
              variant="secondary"
              size="lg"
              disabled={busy}
              onPress={() => {
                setError(null);
                setStep((s) => Math.max(0, s - 1));
              }}
              style={{ flex: 1 }}
            />
          ) : null}
          <Button
            title={lastStep ? tr("onboarding.finish") : tr("onboarding.next")}
            size="lg"
            loading={busy}
            disabled={!canContinue}
            onPress={next}
            style={{ flex: 1 }}
          />
        </View>
      </Screen>

      <ConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title={tr("account.signOutConfirmTitle")}
        description={tr("account.signOutConfirmDescription")}
        confirmLabel={tr("account.signOut")}
        tone="danger"
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut();
        }}
      />
    </>
  );
}
