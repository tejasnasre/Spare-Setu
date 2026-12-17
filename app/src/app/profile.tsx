import { useState, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { authClient } from "@/lib/auth-client";
import { useBusinessProfile, useUpdateBusinessProfile } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { signInContact } from "@/lib/identity";
import { useAppTheme } from "@/theme";
import { Button, Card, Chip, Icon, Input, Notice, Screen, ScreenHeader, Switch, Text, type IconName } from "@/components/ui";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import type { BusinessProfile, BusinessProfileUpdate } from "@/lib/types";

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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const PINCODE_RE = /^[1-9]\d{5}$/;
const WEBSITE_RE = /^https?:\/\/[^\s]+\.[^\s]+/i;

type FormState = {
  name: string;
  tradeName: string;
  legalName: string;
  businessType: string;
  constitution: string;
  gstin: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  description: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  district: string;
  pincode: string;
  deliveryRadius: string;
  offersPickup: boolean;
  offersDelivery: boolean;
};

type FieldKey = keyof FormState;
type FieldErrors = Partial<Record<FieldKey, string>>;

function normalizeMobile(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

function canonical(form: FormState): FormState {
  return {
    ...form,
    name: form.name.trim(),
    tradeName: form.tradeName.trim(),
    legalName: form.legalName.trim(),
    gstin: form.gstin.trim().toUpperCase(),
    contactEmail: form.contactEmail.trim().toLowerCase(),
    contactPhone: normalizeMobile(form.contactPhone) ?? form.contactPhone.trim(),
    website: form.website.trim(),
    description: form.description.trim(),
    addressLine1: form.addressLine1.trim(),
    addressLine2: form.addressLine2.trim(),
    landmark: form.landmark.trim(),
    city: form.city.trim(),
    district: form.district.trim(),
    pincode: form.pincode.trim(),
    deliveryRadius: form.deliveryRadius.trim(),
  };
}

function toForm(p: BusinessProfile, userName: string): FormState {
  return canonical({
    name: userName,
    tradeName: p.tradeName ?? "",
    legalName: p.legalName,
    businessType: p.businessType,
    constitution: p.constitution,
    gstin: p.gstin ?? "",
    contactEmail: p.contactEmail,
    contactPhone: p.contactPhone,
    website: p.website ?? "",
    description: p.description ?? "",
    addressLine1: p.addressLine1,
    addressLine2: p.addressLine2 ?? "",
    landmark: p.landmark ?? "",
    city: p.city,
    district: p.district,
    pincode: p.pincode,
    deliveryRadius: String(p.deliveryRadiusKm ?? 15),
    offersPickup: p.offersPickup,
    offersDelivery: p.offersDelivery,
  });
}

/**
 * Edit personal + business profile for the active business.
 * PATCH /v1/businesses/me only accepts changed fields; cleared optional text is sent as null.
 */
export default function ProfileScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const biz = useBusinessProfile(true);
  const profile = biz.data?.profile;

  return (
    <Screen scroll keyboard header={<ScreenHeader title={tr("profile.title")} />} style={{ gap: t.spacing.lg }}>
      {biz.isLoading && !profile ? (
        <View style={{ paddingVertical: t.spacing["3xl"], alignItems: "center" }}>
          <ActivityIndicator color={t.colors.accent} />
        </View>
      ) : !profile ? (
        <Notice tone="destructive" title={tr("profile.couldntLoad")}>
          {biz.error?.message ?? tr("common.somethingWentWrong")}
        </Notice>
      ) : (
        <ProfileForm
          key={profile.organizationId}
          profile={profile}
          initialName={viewer.user?.name ?? ""}
          signInContactValue={signInContact(viewer.user)}
        />
      )}
    </Screen>
  );
}

function ProfileForm({
  profile,
  initialName,
  signInContactValue,
}: {
  profile: BusinessProfile;
  initialName: string;
  signInContactValue: string;
}) {
  const t = useAppTheme();
  const tr = useTranslation();
  const updateProfile = useUpdateBusinessProfile();
  const [form, setForm] = useState<FormState>(() => toForm(profile, initialName));
  const [baseline, setBaseline] = useState<FormState>(() => toForm(profile, initialName));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "destructive" | "success" | "default"; title: string; body?: string } | null>(null);

  function change<K extends FieldKey>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    if (notice && notice.tone !== "destructive") setNotice(null);
  }

  function validate(): { errors: FieldErrors; patch: BusinessProfileUpdate; name: string } {
    const next = canonical(form);
    const errs: FieldErrors = {};
    const patch: BusinessProfileUpdate = {};

    if (next.name.length < 2) errs.name = tr("profile.nameInvalid");
    if (next.legalName.length < 2) errs.legalName = tr("profile.legalNameRequired");
    if (next.addressLine1.length < 2) errs.addressLine1 = tr("profile.addressRequired");
    if (next.city.length < 2) errs.city = tr("profile.cityRequired");
    if (next.district.length < 2) errs.district = tr("profile.districtRequired");
    if (!EMAIL_RE.test(next.contactEmail)) errs.contactEmail = tr("profile.emailInvalid");
    if (!PINCODE_RE.test(next.pincode)) errs.pincode = tr("profile.pincodeInvalid");

    const phone = normalizeMobile(next.contactPhone);
    if (!phone) errs.contactPhone = tr("profile.phoneInvalid");

    if (!next.gstin && baseline.gstin) {
      errs.gstin = tr("profile.gstinCannotRemove");
    } else if (next.gstin && !GSTIN_RE.test(next.gstin)) {
      errs.gstin = tr("profile.gstinInvalid");
    }

    if (next.website && !WEBSITE_RE.test(next.website)) errs.website = tr("profile.websiteInvalid");

    const radius = Number(next.deliveryRadius);
    const radiusOk = next.deliveryRadius !== "" && Number.isFinite(radius) && radius >= 0 && radius <= 200;
    if (!radiusOk) errs.deliveryRadius = tr("profile.deliveryRadiusInvalid");

    if (Object.values(errs).some(Boolean)) return { errors: errs, patch, name: next.name };

    if (next.legalName !== baseline.legalName) patch.legalName = next.legalName;
    if (next.tradeName !== baseline.tradeName) patch.tradeName = next.tradeName || null;
    if (next.businessType !== baseline.businessType) patch.businessType = next.businessType;
    if (next.constitution !== baseline.constitution) patch.constitution = next.constitution;
    if (next.gstin && next.gstin !== baseline.gstin) patch.gstin = next.gstin;
    if (next.contactEmail !== baseline.contactEmail) patch.contactEmail = next.contactEmail;
    if (phone && phone !== normalizeMobile(baseline.contactPhone)) patch.contactPhone = phone;
    if (next.website !== baseline.website) patch.website = next.website || null;
    if (next.description !== baseline.description) patch.description = next.description || null;
    if (next.addressLine1 !== baseline.addressLine1) patch.addressLine1 = next.addressLine1;
    if (next.addressLine2 !== baseline.addressLine2) patch.addressLine2 = next.addressLine2 || null;
    if (next.landmark !== baseline.landmark) patch.landmark = next.landmark || null;
    if (next.city !== baseline.city) patch.city = next.city;
    if (next.district !== baseline.district) patch.district = next.district;
    if (next.pincode !== baseline.pincode) patch.pincode = next.pincode;
    if (next.offersPickup !== baseline.offersPickup) patch.offersPickup = next.offersPickup;
    if (next.offersDelivery !== baseline.offersDelivery) patch.offersDelivery = next.offersDelivery;
    if (radiusOk && radius !== Number(baseline.deliveryRadius)) patch.deliveryRadiusKm = radius;

    return { errors: errs, patch, name: next.name };
  }

  async function save() {
    const { errors: nextErrors, patch, name } = validate();
    if (Object.values(nextErrors).some(Boolean)) {
      setErrors(nextErrors);
      setNotice({ tone: "destructive", title: tr("profile.fixFields") });
      return;
    }
    const nameChanged = name !== baseline.name;
    if (!nameChanged && Object.keys(patch).length === 0) {
      setNotice({ tone: "default", title: tr("profile.noChanges") });
      return;
    }

    setSaving(true);
    setNotice(null);
    setErrors({});
    try {
      if (nameChanged) {
        const res = await authClient.updateUser({ name });
        if (res.error) throw new Error(res.error.message ?? tr("profile.couldntSave"));
      }
      if (Object.keys(patch).length > 0) {
        await updateProfile.mutateAsync(patch);
      }
      const next = canonical(form);
      setBaseline(next);
      setForm(next);
      setNotice({ tone: "success", title: tr("profile.saved") });
    } catch (err) {
      setNotice({ tone: "destructive", title: tr("profile.couldntSave"), body: err instanceof Error ? err.message : undefined });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SectionCard icon="user" title={tr("profile.personal")}>
        <Input
          label={tr("profile.yourName")}
          value={form.name}
          onChangeText={(v) => change("name", v)}
          autoCapitalize="words"
          autoComplete="name"
          error={errors.name}
        />
        <View style={{ gap: t.spacing.xs }}>
          <Text variant="label">{tr("profile.signInContact")}</Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: t.spacing.sm,
              minHeight: 44,
              paddingHorizontal: t.spacing.md,
              borderRadius: t.radius.md,
              backgroundColor: t.colors.fieldBackground,
            }}
          >
            <Icon name={signInContactValue.includes("@") ? "mail" : "phone"} size={18} color="muted" />
            <Text color="muted" numberOfLines={1} style={{ flex: 1 }}>
              {signInContactValue}
            </Text>
          </View>
          <Text variant="caption" color="muted">
            {tr("profile.signInContactNote")}
          </Text>
        </View>
      </SectionCard>

      <SectionCard icon="building" title={tr("profile.business")}>
        <View style={{ gap: t.spacing.xs }}>
          <Input
            label={tr("profile.displayName")}
            value={form.tradeName}
            onChangeText={(v) => change("tradeName", v)}
            placeholder={form.legalName || tr("profile.displayName")}
            autoCapitalize="words"
          />
          <Text variant="caption" color="muted">
            {tr("profile.displayNameHint")}
          </Text>
        </View>
        <Input
          label={tr("profile.legalName")}
          value={form.legalName}
          onChangeText={(v) => change("legalName", v)}
          autoCapitalize="words"
          error={errors.legalName}
        />
        <ChoiceGroup
          label={tr("profile.businessType")}
          value={form.businessType}
          options={types}
          onChange={(v) => change("businessType", v)}
        />
        <ChoiceGroup
          label={tr("profile.structure")}
          value={form.constitution}
          options={constitutions}
          onChange={(v) => change("constitution", v)}
        />
        <View style={{ gap: t.spacing.xs }}>
          <Input
            label={tr("profile.gstin")}
            value={form.gstin}
            onChangeText={(v) => change("gstin", v.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={15}
            placeholder="27ABCDE1234F1Z5"
            error={errors.gstin}
          />
          <Text variant="caption" color="muted">
            {tr("profile.gstinHint")}
          </Text>
        </View>
        <Input
          label={tr("profile.contactEmail")}
          value={form.contactEmail}
          onChangeText={(v) => change("contactEmail", v)}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          error={errors.contactEmail}
        />
        <Input
          label={tr("profile.contactPhone")}
          value={form.contactPhone}
          onChangeText={(v) => change("contactPhone", v)}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholder="98xxxxxxxx"
          error={errors.contactPhone}
        />
        <Input
          label={tr("profile.website")}
          value={form.website}
          onChangeText={(v) => change("website", v)}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={tr("profile.websitePlaceholder")}
          error={errors.website}
        />
        <Input
          label={tr("profile.description")}
          value={form.description}
          onChangeText={(v) => change("description", v)}
          placeholder={tr("profile.descriptionPlaceholder")}
          multiline
          style={{ minHeight: 92, textAlignVertical: "top" }}
        />
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
          <Icon name="info" size={16} color="muted" />
          <Text variant="caption" color="muted" style={{ flex: 1 }}>
            {tr("profile.reverifyNote")}
          </Text>
        </View>
      </SectionCard>

      <SectionCard icon="pin" title={tr("profile.address")}>
        <Input
          label={tr("profile.addressLine1")}
          value={form.addressLine1}
          onChangeText={(v) => change("addressLine1", v)}
          placeholder={tr("profile.addressLine1Placeholder")}
          error={errors.addressLine1}
        />
        <Input label={tr("profile.addressLine2")} value={form.addressLine2} onChangeText={(v) => change("addressLine2", v)} />
        <Input label={tr("profile.landmark")} value={form.landmark} onChangeText={(v) => change("landmark", v)} />
        <View style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <Input label={tr("profile.city")} value={form.city} onChangeText={(v) => change("city", v)} error={errors.city} />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label={tr("profile.district")}
              value={form.district}
              onChangeText={(v) => change("district", v)}
              error={errors.district}
            />
          </View>
        </View>
        <Input
          label={tr("profile.pincode")}
          value={form.pincode}
          onChangeText={(v) => change("pincode", v.replace(/\D/g, ""))}
          keyboardType="number-pad"
          maxLength={6}
          error={errors.pincode}
        />
        <View style={{ gap: t.spacing.xs }}>
          <Text variant="label">{tr("profile.state")}</Text>
          <View
            style={{
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: t.spacing.md,
              borderRadius: t.radius.md,
              backgroundColor: t.colors.fieldBackground,
            }}
          >
            <Text color="muted">
              {profile.state} · {profile.stateCode}
            </Text>
          </View>
          <Text variant="caption" color="muted">
            {tr("profile.stateHint")}
          </Text>
        </View>
      </SectionCard>

      <SectionCard icon="store" title={tr("profile.selling")}>
        <SwitchRow
          title={tr("profile.offersPickup")}
          subtitle={tr("profile.offersPickupHint")}
          checked={form.offersPickup}
          onChange={(v) => change("offersPickup", v)}
        />
        <SwitchRow
          title={tr("profile.offersDelivery")}
          subtitle={tr("profile.offersDeliveryHint")}
          checked={form.offersDelivery}
          onChange={(v) => change("offersDelivery", v)}
        />
        {form.offersDelivery ? (
          <Input
            label={tr("profile.deliveryRadius")}
            value={form.deliveryRadius}
            onChangeText={(v) => change("deliveryRadius", v.replace(/[^\d.]/g, ""))}
            keyboardType="decimal-pad"
            error={errors.deliveryRadius}
          />
        ) : null}
      </SectionCard>

      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.body}
        </Notice>
      ) : null}

      <Button title={tr("profile.save")} size="lg" loading={saving} disabled={saving} onPress={() => void save()} />
      <View style={{ height: t.spacing.md }} />
    </>
  );
}

function SectionCard({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  const t = useAppTheme();
  return (
    <Card style={{ gap: t.spacing.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.default,
          }}
        >
          <Icon name={icon} size={16} color="accent" />
        </View>
        <Text variant="heading">{title}</Text>
      </View>
      {children}
    </Card>
  );
}

function ChoiceGroup({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, TranslationKey])[];
  onChange: (v: string) => void;
}) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <View style={{ gap: t.spacing.sm }}>
      <Text variant="label">{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
        {options.map(([v, l]) => (
          <Chip key={v} label={tr(l)} selected={value === v} onPress={() => onChange(v)} />
        ))}
      </View>
    </View>
  );
}

function SwitchRow({
  title,
  subtitle,
  checked,
  onChange,
}: {
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useAppTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body">{title}</Text>
        <Text variant="caption" color="muted">
          {subtitle}
        </Text>
      </View>
      <Switch checked={checked} onCheckedChange={onChange}>
        <Switch.Track>
          <Switch.Thumb />
        </Switch.Track>
      </Switch>
    </View>
  );
}
