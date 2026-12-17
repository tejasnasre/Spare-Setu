import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { authClient } from "@/lib/auth-client";
import { useAppTheme } from "@/theme";
import { Button, GrainFill, Icon, Input, Notice, Screen, Text, type IconName } from "@/components/ui";
import { OtpInput } from "@/shared/components/otp-input";
import { useTranslation, type TranslationKey } from "@/lib/i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_RE = /^[6-9]\d{9}$/;
const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;
/** Dark ink that stays readable on the warm gradient hero in both light and dark themes. */
const INK = "#1F1206";
const HERO_COLORS: [string, string] = ["#F8C078", "#D9651B"];

type Method = "email" | "phone";

const trustBadges: { icon: IconName; key: TranslationKey }[] = [
  { icon: "pin", key: "signIn.badgeNearby" },
  { icon: "receipt", key: "signIn.badgeGst" },
  { icon: "shield", key: "signIn.badgeSecure" },
];

/**
 * Modal email / mobile OTP sign in / sign up. Enter an email or Indian mobile
 * number, get a 6-digit code, verify. A new email or number creates the account
 * on verify; the auth guard then sends the user to onboarding (no business yet)
 * or back to where they were.
 */
export default function SignIn() {
  const t = useAppTheme();
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const [method, setMethod] = useState<Method>("email");
  const [step, setStep] = useState<"enter" | "otp">("enter");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [otpError, setOtpError] = useState(false);
  const [otpKey, setOtpKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const cleanEmail = email.trim().toLowerCase();
  const emailValid = EMAIL_RE.test(cleanEmail);
  const mobileValid = MOBILE_RE.test(mobile);
  const phoneNumber = `+91${mobile}`;
  const canSend = method === "email" ? emailValid : mobileValid;
  const isOtp = step === "otp";
  const targetLabel = method === "email" ? cleanEmail : `+91 ${mobile}`;

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function sendCode() {
    if (!canSend) {
      return setError(tr(method === "email" ? "signIn.invalidEmail" : "signIn.invalidPhone"));
    }
    setError(null);
    setBusy(true);
    const res =
      method === "email"
        ? await authClient.emailOtp.sendVerificationOtp({ email: cleanEmail, type: "sign-in" })
        : await authClient.phoneNumber.sendOtp({ phoneNumber });
    setBusy(false);
    if (res.error) return setError(res.error.message ?? tr("signIn.couldNotSend"));
    setCode("");
    setOtpError(false);
    setOtpKey((k) => k + 1);
    setCooldown(RESEND_SECONDS);
    setStep("otp");
  }

  async function verify(value: string) {
    if (verifying || value.length !== OTP_LENGTH) return;
    setError(null);
    setVerifying(true);
    const res =
      method === "email"
        ? await authClient.signIn.emailOtp({ email: cleanEmail, otp: value })
        : await authClient.phoneNumber.verify({ phoneNumber, code: value });
    setVerifying(false);
    if (res.error) {
      const codeName = (res.error as { code?: string }).code;
      setOtpError(true);
      setError(
        codeName === "OTP_EXPIRED" || codeName === "OTP_NOT_FOUND"
          ? tr("signIn.codeExpired")
          : codeName === "TOO_MANY_ATTEMPTS"
            ? tr("signIn.tooManyAttempts")
            : codeName === "INVALID_OTP"
              ? tr("signIn.invalidCode")
              : (res.error.message ?? tr("signIn.couldntSignIn")),
      );
      return;
    }
    // Signed in: the root auth guard swaps this modal for the app or onboarding.
  }

  function chooseMethod(next: Method) {
    if (next === method) return;
    setMethod(next);
    setError(null);
    setOtpError(false);
    setCode("");
  }

  function backToEnter() {
    setStep("enter");
    setError(null);
    setOtpError(false);
    setCode("");
  }

  return (
    <Screen scroll keyboard padded={false} edges={["bottom"]} style={{ flexGrow: 1, padding: 0 }}>
      {/* Gradient hero — starts at y=0 so the status bar sits on the same gradient.
          Dark icons on this warm background are set per-screen in _layout.tsx. */}
      <View
        style={{
          overflow: "hidden",
          borderBottomLeftRadius: 32,
          borderBottomRightRadius: 32,
          backgroundColor: t.colors.accent,
          paddingHorizontal: t.spacing.lg,
          paddingTop: insets.top + t.spacing.sm,
          paddingBottom: 54,
        }}
      >
        <GrainFill colors={HERO_COLORS} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 40 }}>
          {/* Same wordmark treatment as the Home header: plain title text, no icon box. */}
          <Text variant="title" style={{ color: INK, flex: 1 }}>
            {tr("signIn.brand")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {isOtp ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("common.back")}
                hitSlop={8}
                onPress={backToEnter}
                style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.35)" }}
              >
                <Icon name="back" size={20} tint={INK} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("signIn.closeA11y")}
              hitSlop={8}
              onPress={() => router.back()}
              style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.35)" }}
            >
              <Icon name="close" size={20} tint={INK} />
            </Pressable>
          </View>
        </View>

        <View style={{ marginTop: 22, gap: 6 }}>
          <Text variant="heading" style={{ color: INK }}>
            {isOtp ? tr("signIn.otpTitle") : tr("signIn.title")}
          </Text>
          <Text style={{ color: INK, opacity: 0.78, fontSize: 15, lineHeight: 21 }}>
            {isOtp ? tr("signIn.otpSentTo", { target: targetLabel }) : tr("signIn.tagline")}
          </Text>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 }}>
          {trustBadges.map((b) => (
            <View
              key={b.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 10,
                height: 30,
                borderRadius: 15,
                backgroundColor: "rgba(255,255,255,0.38)",
              }}
            >
              <Icon name={b.icon} size={14} tint={INK} />
              <Text variant="caption" style={{ color: INK, fontWeight: "600" }}>
                {tr(b.key)}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* Overlapping flat form card */}
      <View
        style={{
          marginTop: -34,
          marginHorizontal: t.spacing.lg,
          marginBottom: t.spacing.xl,
          borderRadius: 26,
          borderWidth: 1,
          borderColor: t.colors.border,
          backgroundColor: t.colors.surface,
          padding: t.spacing.lg,
          gap: t.spacing.lg,
        }}
      >
        {!isOtp ? (
          <>
            <MethodToggle method={method} onChange={chooseMethod} />
            <View style={{ gap: t.spacing.md }}>
              {method === "email" ? (
                <Input
                  label={tr("signIn.workEmail")}
                  value={email}
                  onChangeText={(v) => {
                    setEmail(v);
                    if (error) setError(null);
                  }}
                  placeholder={tr("signIn.emailPlaceholder")}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  onSubmitEditing={() => {
                    if (emailValid) void sendCode();
                  }}
                />
              ) : (
                <Input
                  label={tr("signIn.mobileNumber")}
                  value={mobile}
                  onChangeText={(v) => {
                    setMobile(v.replace(/\D/g, "").slice(0, 10));
                    if (error) setError(null);
                  }}
                  placeholder={tr("signIn.mobilePlaceholder")}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  maxLength={10}
                  returnKeyType="send"
                  onSubmitEditing={() => {
                    if (mobileValid) void sendCode();
                  }}
                />
              )}
              {error ? (
                <Notice tone="destructive" title={tr("signIn.couldNotSend")}>
                  {error}
                </Notice>
              ) : null}
              <Button title={tr("signIn.sendCode")} size="lg" loading={busy} disabled={!canSend} onPress={() => void sendCode()} />
            </View>
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 10,
                borderRadius: 14,
                backgroundColor: t.colors.default,
                padding: t.spacing.md,
              }}
            >
              <Icon name="shield" size={18} color="accent" />
              <Text variant="caption" color="muted" style={{ flex: 1 }}>
                {tr("signIn.newHereNote")}
              </Text>
            </View>
          </>
        ) : (
          <View style={{ gap: t.spacing.lg }}>
            <View style={{ alignItems: "center" }}>
              <OtpInput
                key={otpKey}
                otpCount={OTP_LENGTH}
                enableAutoFocus
                inputWidth={40}
                inputHeight={52}
                inputBorderRadius={t.radius.md}
                focusedBackgroundColor={t.colors.fieldBackground}
                unfocusedBackgroundColor={t.colors.fieldBackground}
                focusedBorderColor={t.colors.accent}
                unfocusedBorderColor={t.colors.border}
                errorBackgroundColor={t.colors.fieldBackground}
                errorBorderColor={t.colors.danger}
                textStyle={{ ...t.typography.heading, color: t.colors.fieldForeground }}
                error={otpError}
                errorMessage=""
                onInputChange={(v) => {
                  setCode(v);
                  if (otpError && v.length > 0) setOtpError(false);
                }}
                onInputFinished={(v) => void verify(v)}
              />
            </View>
            {error ? (
              <Notice tone="destructive" title={tr("signIn.couldntSignIn")}>
                {error}
              </Notice>
            ) : null}
            <Button
              title={tr("signIn.verify")}
              size="lg"
              loading={verifying}
              disabled={code.length !== OTP_LENGTH}
              onPress={() => void verify(code)}
            />
            <View style={{ alignItems: "center", gap: t.spacing.sm }}>
              {cooldown > 0 ? (
                <Text variant="label" color="muted">
                  {tr("signIn.resendIn", { seconds: cooldown })}
                </Text>
              ) : (
                <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={() => void sendCode()}>
                  <Text variant="label" color="link">
                    {tr("signIn.resend")}
                  </Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" hitSlop={8} onPress={backToEnter}>
                <Text variant="caption" color="muted">
                  {tr("signIn.useDifferent")}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

function MethodToggle({ method, onChange }: { method: Method; onChange: (m: Method) => void }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const options: { value: Method; label: TranslationKey }[] = [
    { value: "email", label: "signIn.methodEmail" },
    { value: "phone", label: "signIn.methodMobile" },
  ];
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 4,
        padding: 4,
        borderRadius: t.radius.lg,
        backgroundColor: t.colors.default,
        borderWidth: 1,
        borderColor: t.colors.border,
      }}
    >
      {options.map((o) => {
        const active = o.value === method;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              height: 38,
              borderRadius: t.radius.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: active ? t.colors.accent : "transparent",
            }}
          >
            <Text variant="label" color={active ? "accentForeground" : "muted"} style={{ fontWeight: "600" }}>
              {tr(o.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
