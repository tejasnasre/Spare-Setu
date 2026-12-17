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
const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;
/** Dark ink that stays readable on the warm gradient hero in both light and dark themes. */
const INK = "#1F1206";
const HERO_COLORS: [string, string] = ["#F8C078", "#D9651B"];

const trustBadges: { icon: IconName; key: TranslationKey }[] = [
  { icon: "pin", key: "signIn.badgeNearby" },
  { icon: "receipt", key: "signIn.badgeGst" },
  { icon: "shield", key: "signIn.badgeSecure" },
];

/**
 * Modal email-OTP sign in / sign up. Enter an email, get a 6-digit code, verify.
 * A new email creates the account on verify; the auth guard then sends the user
 * to onboarding (no business yet) or back to where they were.
 */
export default function SignIn() {
  const t = useAppTheme();
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [otpError, setOtpError] = useState(false);
  const [otpKey, setOtpKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const cleanEmail = email.trim().toLowerCase();
  const emailValid = EMAIL_RE.test(cleanEmail);
  const isOtp = step === "otp";

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function sendCode() {
    if (!emailValid) return setError(tr("signIn.invalidEmail"));
    setError(null);
    setBusy(true);
    const res = await authClient.emailOtp.sendVerificationOtp({ email: cleanEmail, type: "sign-in" });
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
    const res = await authClient.signIn.emailOtp({ email: cleanEmail, otp: value });
    setVerifying(false);
    if (res.error) {
      const code = (res.error as { code?: string }).code;
      setOtpError(true);
      setError(
        code === "OTP_EXPIRED"
          ? tr("signIn.codeExpired")
          : code === "TOO_MANY_ATTEMPTS"
            ? tr("signIn.tooManyAttempts")
            : code === "INVALID_OTP"
              ? tr("signIn.invalidCode")
              : (res.error.message ?? tr("signIn.couldntSignIn")),
      );
      return;
    }
    // Signed in: the root auth guard swaps this modal for the app or onboarding.
  }

  function backToEmail() {
    setStep("email");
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
          paddingBottom: 58,
        }}
      >
        <GrainFill colors={HERO_COLORS} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 40 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: INK, alignItems: "center", justifyContent: "center" }}>
              <Icon name="box" size={18} tint="#FFFFFF" />
            </View>
            <Text variant="heading" style={{ color: INK }}>
              {tr("signIn.brand")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {isOtp ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("common.back")}
                hitSlop={8}
                onPress={backToEmail}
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

        {/* 2-step progress */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 20 }}>
          <StepPill label={tr("signIn.stepEmail")} active={!isOtp} done={isOtp} />
          <View style={{ width: 16, height: 2, borderRadius: 1, backgroundColor: "rgba(31,18,6,0.22)" }} />
          <StepPill label={tr("signIn.stepVerify")} active={isOtp} done={false} />
        </View>

        <View style={{ marginTop: 16, gap: 8 }}>
          <Text variant="display" style={{ color: INK }}>
            {isOtp ? tr("signIn.otpTitle") : tr("signIn.title")}
          </Text>
          <Text style={{ color: INK, opacity: 0.78, fontSize: 15, lineHeight: 21 }}>
            {isOtp ? tr("signIn.otpSentTo", { email: cleanEmail }) : tr("signIn.tagline")}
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
            <View style={{ gap: t.spacing.md }}>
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
              {error ? (
                <Notice tone="destructive" title={tr("signIn.couldNotSend")}>
                  {error}
                </Notice>
              ) : null}
              <Button title={tr("signIn.sendCode")} size="lg" loading={busy} disabled={!emailValid} onPress={() => void sendCode()} />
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
              <Pressable accessibilityRole="button" hitSlop={8} onPress={backToEmail}>
                <Text variant="caption" color="muted">
                  {tr("signIn.changeEmail")}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

function StepPill({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  const t = useAppTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 28,
        paddingHorizontal: 10,
        borderRadius: t.radius.full,
        backgroundColor: active ? INK : "rgba(255,255,255,0.38)",
      }}
    >
      {done ? <Icon name="check" size={14} tint={INK} /> : null}
      <Text variant="caption" style={{ color: active ? "#FFFFFF" : INK, fontWeight: "600" }}>
        {label}
      </Text>
    </View>
  );
}
