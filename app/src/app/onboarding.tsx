import { useState } from "react";
import { View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { authClient, signOut, useSession } from "@/lib/auth-client";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { useLocation } from "@/lib/location";
import { useAppTheme } from "@/theme";
import { Button, Card, Chip, Icon, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";

const types = [
  ["manufacturer", "Factory"],
  ["dealer", "Dealer"],
  ["distributor", "Distributor"],
  ["repair_shop", "Repair shop"],
] as const;

const constitutions = [
  ["proprietorship", "Proprietor"],
  ["partnership", "Partnership"],
  ["llp", "LLP"],
  ["private_limited", "Pvt Ltd"],
] as const;

const intents = [
  ["buy", "Buy parts"],
  ["sell", "Sell parts"],
  ["both", "Buy and sell"],
] as const;

/**
 * Minimum KYB to start: who you are, where you are, how to reach you.
 * GSTIN is optional here (checked server-side); documents come later from Account.
 */
export default function Onboarding() {
  const t = useAppTheme();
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
      setError(e instanceof Error ? e.message : "Could not register");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll header={<ScreenHeader title="Your business" showBack={false} />} style={{ gap: t.spacing.lg }}>
      <Text color="muted">One step before you can buy or sell. Takes about a minute.</Text>
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">I want to</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {intents.map(([v, l]) => (
            <Chip key={v} label={l} selected={intent === v} onPress={() => setIntent(v)} />
          ))}
        </View>
        <Text variant="caption" color="muted">
          {intent === "buy"
            ? "You can still list stock later — switch on quote requests in Account."
            : "Nearby buyers' part requests will be routed to you. You can change this anytime in Account."}
        </Text>
      </View>
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">You are a</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {types.map(([v, l]) => (
            <Chip key={v} label={l} selected={f.businessType === v} onPress={() => set("businessType")(v)} />
          ))}
        </View>
      </View>
      <Input label="Business legal name" value={f.legalName} onChangeText={set("legalName")} placeholder="As on GST certificate" />
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="label">Business type</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
          {constitutions.map(([v, l]) => (
            <Chip key={v} label={l} selected={f.constitution === v} onPress={() => set("constitution")(v)} />
          ))}
        </View>
      </View>
      <Input label="GSTIN (optional)" value={f.gstin} onChangeText={set("gstin")} autoCapitalize="characters" maxLength={15} placeholder="27ABCDE1234F1Z5" />
      <Input label="Address" value={f.addressLine1} onChangeText={set("addressLine1")} placeholder="Plot no., MIDC Hingna" />
      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input label="City" value={f.city} onChangeText={(v) => setF((p) => ({ ...p, city: v, district: v }))} />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Pincode" value={f.pincode} onChangeText={set("pincode")} keyboardType="number-pad" maxLength={6} />
        </View>
      </View>
      <Input label="Phone" value={f.contactPhone} onChangeText={set("contactPhone")} keyboardType="phone-pad" placeholder="98xxxxxxxx" />
      <Input label="Business email" value={f.contactEmail} onChangeText={set("contactEmail")} keyboardType="email-address" autoCapitalize="none" />
      <Card>
        <View style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "center" }}>
          <Icon name="pin" color={coords ? "success" : "muted"} />
          <Text style={{ flex: 1 }} color={coords ? "foreground" : "muted"}>
            {coords ? "Location set. Used to find sellers near you." : loc.status === "denied" ? "Location needed to match nearby sellers." : "Getting your location…"}
          </Text>
        </View>
        {(loc.status === "denied" || loc.status === "error") && <Button title="Allow location" size="sm" variant="secondary" onPress={loc.request} />}
      </Card>
      <Text variant="caption" color="muted">
        By continuing you accept the Terms of Service and Seller Agreement.
      </Text>
      {error && <Notice tone="destructive" title="Couldn't register">{error}</Notice>}
      <Button title="Continue" size="lg" loading={busy} disabled={!canSubmit} onPress={submit} />
      <Button title="Sign out" variant="ghost" onPress={() => signOut()} />
    </Screen>
  );
}
