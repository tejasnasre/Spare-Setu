import { useState } from "react";
import { View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { authClient, signOut, useSession } from "@/lib/auth-client";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { useLocation } from "@/lib/location";
import { useAppTheme } from "@/theme";
import { Button, Card, Chip, Icon, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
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

/**
 * Minimum KYB to start: who you are, where you are, how to reach you.
 * GSTIN is optional here (checked server-side); documents come later from Account.
 */
export default function Onboarding() {
  const t = useAppTheme();
  const tr = useTranslation();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const loc = useLocation();
  const [f, setF] = useState({
    businessType: "manufacturer" as string,
    constitution: "proprietorship" as string,
    legalName: "",
    gstin: "",
    addressLine1: "",
    city: "Nagpur",
    district: "Nagpur",
    pincode: "",
    contactPhone: "",
    contactEmail: session?.user.email ?? "",
  });
  const [intent, setIntent] = useState<"buy" | "sell" | "both">("both");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const coords = loc.location?.coords;
  const canSubmit = f.legalName && f.addressLine1 && /^[1-9]\d{5}$/.test(f.pincode) && f.contactPhone.length >= 10 && coords;

  async function submit() {
    if (!coords) return;
    setBusy(true);
    setError(null);
    try {
      const gstin = f.gstin.trim().toUpperCase();
      const res = await api<{ id?: string; organization?: { id: string } }>("/v1/businesses", {
        body: {
          ...f,
          gstin: gstin || undefined,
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
    <Screen scroll header={<ScreenHeader title={tr("onboarding.title")} showBack={false} />} style={{ gap: t.spacing.lg }}>
      <Text color="muted">{tr("onboarding.intro")}</Text>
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
      <Input label={tr("onboarding.businessLegalName")} value={f.legalName} onChangeText={set("legalName")} placeholder={tr("onboarding.businessLegalNamePlaceholder")} />
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">{tr("onboarding.businessType")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {constitutions.map(([v, l]) => (
            <Chip key={v} label={tr(l as TranslationKey)} selected={f.constitution === v} onPress={() => set("constitution")(v)} />
          ))}
        </View>
      </View>
      <Input label={tr("onboarding.gstinOptional")} value={f.gstin} onChangeText={set("gstin")} autoCapitalize="characters" maxLength={15} placeholder="27ABCDE1234F1Z5" />
      <Input label={tr("onboarding.address")} value={f.addressLine1} onChangeText={set("addressLine1")} placeholder={tr("onboarding.addressPlaceholder")} />
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label={tr("onboarding.city")} value={f.city} onChangeText={(v) => setF((p) => ({ ...p, city: v, district: v }))} />
        </View>
        <View style={{ flex: 1 }}>
          <Input label={tr("onboarding.pincode")} value={f.pincode} onChangeText={set("pincode")} keyboardType="number-pad" maxLength={6} />
        </View>
      </View>
      <Input label={tr("onboarding.phone")} value={f.contactPhone} onChangeText={set("contactPhone")} keyboardType="phone-pad" placeholder="98xxxxxxxx" />
      <Input label={tr("onboarding.businessEmail")} value={f.contactEmail} onChangeText={set("contactEmail")} keyboardType="email-address" autoCapitalize="none" />
      <Card>
        <View style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "center" }}>
          <Icon name="pin" color={coords ? "success" : "muted"} />
          <Text style={{ flex: 1 }} color={coords ? "foreground" : "muted"}>
            {coords ? (loc.area ? tr("onboarding.locationSetAt", { place: loc.area }) : tr("onboarding.locationSet")) : loc.status === "denied" ? tr("onboarding.locationNeeded") : tr("onboarding.gettingLocation")}
          </Text>
        </View>
        {(loc.status === "denied" || loc.status === "error") && <Button title={tr("onboarding.allowLocation")} size="sm" variant="secondary" onPress={loc.request} />}
      </Card>
      <Text variant="caption" color="muted">
        {tr("onboarding.termsCaption")}
      </Text>
      {error && <Notice tone="destructive" title={tr("onboarding.couldntRegister")}>{error}</Notice>}
      <Button title={tr("onboarding.continue")} size="lg" loading={busy} disabled={!canSubmit} onPress={submit} />
      <Button title={tr("account.signOut")} variant="ghost" onPress={() => signOut()} />
    </Screen>
  );
}
