import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { router } from "expo-router";
import { authClient } from "@/lib/auth-client";
import { useAppTheme } from "@/theme";
import { Button, Icon, Input, Notice, Screen, Text } from "@/components/ui";
import { OtpInput } from "@/shared/components/otp-input";
import { useTranslation } from "@/lib/i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

/**
 * Modal email-OTP sign in / sign up. Enter an email, get a 6-digit code, verify.
 * A new email creates the account on verify; the auth guard then sends the user
 * to onboarding (no business yet) or back to where they were.
 */
export default function SignIn() {
  const t = useAppTheme();
  const tr = useTranslation();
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

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen scroll style={{ flexGrow: 1, justifyContent: "center", gap: t.spacing.xl }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {step === "otp" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("common.back")}
              hitSlop={12}
              onPress={() => {
                setStep("email");
                setError(null);
                setOtpError(false);
              }}
              style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="back" size={22} />
            </Pressable>
          ) : (
            <View style={{ width: 36 }} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("signIn.closeA11y")}
            hitSlop={12}
            onPress={() => router.back()}
            style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="close" size={22} />
          </Pressable>
        </View>

        <View style={{ gap: t.spacing.md }}>
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: t.radius.lg,
              backgroundColor: t.colors.accent,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name={step === "otp" ? "shield" : "box"} size={26} color="accentForeground" />
          </View>
          <View style={{ gap: t.spacing.xs }}>
            <Text variant="title">{step === "email" ? tr("signIn.title") : tr("signIn.otpTitle")}</Text>
            <Text color="muted">
              {step === "email" ? tr("signIn.tagline") : tr("signIn.otpSentTo", { email: cleanEmail })}
            </Text>
          </View>
        </View>

        {step === "email" ? (
          <View style={{ gap: t.spacing.lg }}>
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
            <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
              {tr("signIn.newHereNote")}
            </Text>
          </View>
        ) : (
          <View style={{ gap: t.spacing.lg }}>
            <OtpInput
              key={otpKey}
              otpCount={OTP_LENGTH}
              enableAutoFocus
              inputWidth={42}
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
            <View style={{ alignItems: "center", justifyContent: "center", minHeight: 28 }}>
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
            </View>
          </View>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
