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
/** Matches the backend's emailAndPassword.minPasswordLength. */
const MIN_PASSWORD_LENGTH = 10;
/** Dark ink that stays readable on the warm gradient hero in both light and dark themes. */
const INK = "#1F1206";
const HERO_COLORS: [string, string] = ["#F8C078", "#D9651B"];

/** One of the three sign-in / sign-up methods the screen offers. */
type Method = "password" | "emailOtp" | "phone";
/** Password mode doubles as sign-up when there's no account yet. */
type Intent = "signIn" | "signUp";
type Step = "enter" | "otp" | "forgot" | "reset";
/** What the 6-digit code on the OTP step is for. */
type OtpPurpose = "email-signin" | "email-verify" | "phone";

const trustBadges: { icon: IconName; key: TranslationKey }[] = [
  { icon: "pin", key: "signIn.badgeNearby" },
  { icon: "receipt", key: "signIn.badgeGst" },
  { icon: "shield", key: "signIn.badgeSecure" },
];

function errorCode(error: unknown): string | undefined {
  return (error as { code?: string } | null)?.code;
}

/**
 * Sign in / create an account with any of three methods:
 * - Password: email + password (new emails verify with a 6-digit code and sign straight in)
 * - Email OTP: a 6-digit code emailed to you (verifying a new email creates the account)
 * - Mobile OTP: a 6-digit SMS code to an Indian mobile (verifying a new number creates the account)
 * Forgot-password uses an emailed code to set a new password, no link needed.
 */
export default function SignIn() {
  const t = useAppTheme();
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const [method, setMethod] = useState<Method>("password");
  const [intent, setIntent] = useState<Intent>("signIn");
  const [step, setStep] = useState<Step>("enter");
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>("email-signin");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [code, setCode] = useState("");
  const [otpError, setOtpError] = useState(false);
  const [otpKey, setOtpKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const cleanEmail = email.trim().toLowerCase();
  const emailValid = EMAIL_RE.test(cleanEmail);
  const mobileValid = MOBILE_RE.test(mobile);
  const passwordValid = password.length >= MIN_PASSWORD_LENGTH;
  const newPasswordValid = newPassword.length >= MIN_PASSWORD_LENGTH;
  const nameValid = name.trim().length > 0;
  const phoneNumber = `+91${mobile}`;
  const targetLabel = method === "phone" ? `+91 ${mobile}` : cleanEmail;
  const isPasswordForm = step === "enter" && method === "password";

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  /** Show the OTP step for a code that was just sent. */
  function startOtp(purpose: OtpPurpose) {
    setOtpPurpose(purpose);
    setCode("");
    setOtpError(false);
    setOtpKey((k) => k + 1);
    setCooldown(RESEND_SECONDS);
    setError(null);
    setNotice(null);
    setStep("otp");
  }

  function backToEnter() {
    setStep("enter");
    setError(null);
    setNotice(null);
    setOtpError(false);
    setCode("");
  }

  function chooseMethod(next: Method) {
    if (next === method) return;
    setMethod(next);
    setError(null);
    setNotice(null);
    setOtpError(false);
    setCode("");
  }

  function switchIntent(next: Intent) {
    setIntent(next);
    setError(null);
    setNotice(null);
  }

  function handleOtpFailure(failure: unknown) {
    const codeName = errorCode(failure);
    setOtpError(true);
    setError(
      codeName === "OTP_EXPIRED" || codeName === "OTP_NOT_FOUND"
        ? tr("signIn.codeExpired")
        : codeName === "TOO_MANY_ATTEMPTS"
          ? tr("signIn.tooManyAttempts")
          : codeName === "INVALID_OTP"
            ? tr("signIn.invalidCode")
            : tr("signIn.couldntSignIn"),
    );
  }

  /** Email-code / mobile-code method: send the sign-in code. */
  async function sendCode() {
    if (method === "emailOtp" && !emailValid) return setError(tr("signIn.invalidEmail"));
    if (method === "phone" && !mobileValid) return setError(tr("signIn.invalidPhone"));
    setError(null);
    setNotice(null);
    setBusy(true);
    const res =
      method === "emailOtp"
        ? await authClient.emailOtp.sendVerificationOtp({ email: cleanEmail, type: "sign-in" })
        : await authClient.phoneNumber.sendOtp({ phoneNumber });
    setBusy(false);
    if (res.error) {
      if (method === "phone") {
        return setError(errorCode(res.error) === "INVALID_PHONE_NUMBER" ? tr("signIn.invalidPhone") : tr("signIn.smsFailed"));
      }
      return setError(res.error.message ?? tr("signIn.couldNotSend"));
    }
    startOtp(method === "emailOtp" ? "email-signin" : "phone");
  }

  /** Password method: sign in, or create the account then verify its email by code. */
  async function submitPassword() {
    if (!emailValid) return setError(tr("signIn.invalidEmail"));
    if (!passwordValid) return setError(tr("signIn.passwordTooShort"));
    if (intent === "signUp" && !nameValid) return setError(tr("signIn.nameRequired"));
    setError(null);
    setNotice(null);
    setBusy(true);
    const res =
      intent === "signUp"
        ? await authClient.signUp.email({ email: cleanEmail, password, name: name.trim() })
        : await authClient.signIn.email({ email: cleanEmail, password });
    setBusy(false);
    if (res.error) {
      const codeName = errorCode(res.error);
      if (codeName === "EMAIL_NOT_VERIFIED") {
        // Correct password, but the email was never verified: send a code and
        // finish verification in-app (verifyEmail auto-signs-in).
        const sent = await authClient.emailOtp.sendVerificationOtp({ email: cleanEmail, type: "email-verification" });
        if (sent.error) return setError(sent.error.message ?? tr("signIn.couldNotSend"));
        return startOtp("email-verify");
      }
      if (codeName === "INVALID_EMAIL_OR_PASSWORD") return setError(tr("signIn.invalidCredentials"));
      if (codeName === "PASSWORD_TOO_SHORT") return setError(tr("signIn.passwordTooShort"));
      return setError(res.error.message ?? tr(intent === "signUp" ? "signIn.couldntCreate" : "signIn.couldntSignIn"));
    }
    if (intent === "signUp") {
      // Backend requires a verified email, so no session yet. Send the
      // verification code; verifying it signs the new account in.
      const sent = await authClient.emailOtp.sendVerificationOtp({ email: cleanEmail, type: "email-verification" });
      if (sent.error) return setError(sent.error.message ?? tr("signIn.couldNotSend"));
      startOtp("email-verify");
    }
    // Sign-in success: the root auth guard swaps this modal for the app.
  }

  /** Verify the code on the OTP step, whatever it was sent for. */
  async function verify(value: string) {
    if (verifying || value.length !== OTP_LENGTH) return;
    setError(null);
    setNotice(null);
    setVerifying(true);
    const res =
      otpPurpose === "phone"
        ? await authClient.phoneNumber.verify({ phoneNumber, code: value })
        : otpPurpose === "email-verify"
          ? await authClient.emailOtp.verifyEmail({ email: cleanEmail, otp: value })
          : await authClient.signIn.emailOtp({ email: cleanEmail, otp: value });
    setVerifying(false);
    if (res.error) return handleOtpFailure(res.error);
    // Signed in: the root auth guard swaps this modal for the app or onboarding.
  }

  /** Resend the code for the current step (sign-in, email verification or reset). */
  async function resendCode() {
    setError(null);
    setBusy(true);
    const res =
      step === "reset"
        ? await authClient.emailOtp.requestPasswordReset({ email: cleanEmail })
        : otpPurpose === "phone"
          ? await authClient.phoneNumber.sendOtp({ phoneNumber })
          : await authClient.emailOtp.sendVerificationOtp({
              email: cleanEmail,
              type: otpPurpose === "email-verify" ? "email-verification" : "sign-in",
            });
    setBusy(false);
    if (res.error) {
      return setError(
        otpPurpose === "phone" && step !== "reset"
          ? tr("signIn.smsFailed")
          : (res.error.message ?? tr("signIn.couldNotSend")),
      );
    }
    setCode("");
    setOtpError(false);
    setOtpKey((k) => k + 1);
    setCooldown(RESEND_SECONDS);
  }

  /** Forgot password: email a 6-digit reset code. */
  async function requestReset() {
    if (!emailValid) return setError(tr("signIn.invalidEmail"));
    setError(null);
    setNotice(null);
    setBusy(true);
    const res = await authClient.emailOtp.requestPasswordReset({ email: cleanEmail });
    setBusy(false);
    if (res.error) return setError(res.error.message ?? tr("signIn.couldNotSend"));
    setCode("");
    setOtpError(false);
    setOtpKey((k) => k + 1);
    setNewPassword("");
    setCooldown(RESEND_SECONDS);
    setStep("reset");
  }

  /** Set a new password with the emailed reset code, then sign straight in. */
  async function submitReset() {
    if (code.length !== OTP_LENGTH) return setError(tr("signIn.invalidCode"));
    if (!newPasswordValid) return setError(tr("signIn.passwordTooShort"));
    setError(null);
    setVerifying(true);
    const res = await authClient.emailOtp.resetPassword({ email: cleanEmail, otp: code, password: newPassword });
    if (res.error) {
      setVerifying(false);
      return handleOtpFailure(res.error);
    }
    const signin = await authClient.signIn.email({ email: cleanEmail, password: newPassword });
    setVerifying(false);
    if (signin.error) {
      // Rare (e.g. rate limit): keep the password so one tap finishes the job.
      setPassword(newPassword);
      setIntent("signIn");
      setStep("enter");
      setCode("");
      setNotice(tr("signIn.passwordResetSignIn"));
    }
    // Signed in: the root auth guard swaps this modal for the app or onboarding.
  }

  const heroTitle =
    step === "otp"
      ? otpPurpose === "email-verify"
        ? tr("signIn.verifyEmailTitle")
        : tr("signIn.otpTitle")
      : step === "forgot"
        ? tr("signIn.resetTitle")
        : step === "reset"
          ? tr("signIn.resetSentTitle")
          : tr("signIn.title");

  const heroTagline =
    step === "otp"
      ? otpPurpose === "email-verify"
        ? tr("signIn.verifyEmailSentTo", { target: targetLabel })
        : tr("signIn.otpSentTo", { target: targetLabel })
      : step === "forgot"
        ? tr("signIn.resetTagline")
        : step === "reset"
          ? tr("signIn.resetSentTo", { target: targetLabel })
          : method === "phone"
            ? tr("signIn.taglineMobile")
            : method === "emailOtp"
              ? tr("signIn.taglineEmailCode")
              : tr("signIn.taglinePassword");

  const errorTitle =
    step === "reset"
      ? tr("signIn.couldntReset")
      : step === "otp"
        ? tr("signIn.couldntSignIn")
        : isPasswordForm
          ? tr(intent === "signUp" ? "signIn.couldntCreate" : "signIn.couldntSignIn")
          : tr("signIn.couldNotSend");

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
            {step !== "enter" ? (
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
            {heroTitle}
          </Text>
          <Text style={{ color: INK, opacity: 0.78, fontSize: 15, lineHeight: 21 }}>{heroTagline}</Text>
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
        {step === "enter" ? (
          <>
            <Segmented
              value={method}
              options={[
                { value: "password", label: "signIn.methodPassword" },
                { value: "emailOtp", label: "signIn.methodEmailOtp" },
                { value: "phone", label: "signIn.methodMobileOtp" },
              ]}
              onChange={chooseMethod}
            />

            {isPasswordForm ? (
              <>
                <View style={{ gap: t.spacing.md }}>
                  {intent === "signUp" ? (
                    <Input
                      label={tr("signIn.name")}
                      value={name}
                      onChangeText={(v) => {
                        setName(v);
                        if (error) setError(null);
                      }}
                      placeholder={tr("signIn.namePlaceholder")}
                      autoCapitalize="words"
                      autoComplete="name"
                      textContentType="name"
                      returnKeyType="next"
                    />
                  ) : null}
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
                    returnKeyType="next"
                  />
                  <Input
                    label={tr("signIn.password")}
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      if (error) setError(null);
                    }}
                    placeholder={tr("signIn.passwordPlaceholder")}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete={intent === "signUp" ? "new-password" : "current-password"}
                    textContentType={intent === "signUp" ? "newPassword" : "password"}
                    returnKeyType="go"
                    onSubmitEditing={() => void submitPassword()}
                    rightAccessory={<PasswordToggle shown={showPassword} onPress={() => setShowPassword((s) => !s)} />}
                  />
                  {intent === "signIn" ? (
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={() => {
                        setError(null);
                        setNotice(null);
                        setStep("forgot");
                      }}
                      style={{ alignSelf: "flex-end" }}
                    >
                      <Text variant="label" color="link">
                        {tr("signIn.forgotPassword")}
                      </Text>
                    </Pressable>
                  ) : null}
                  {error ? (
                    <Notice tone="destructive" title={errorTitle}>
                      {error}
                    </Notice>
                  ) : null}
                  {notice ? (
                    <Notice tone="success" title={tr("signIn.passwordResetTitle")}>
                      {notice}
                    </Notice>
                  ) : null}
                  <Button
                    title={tr(intent === "signUp" ? "signIn.createAccount" : "signIn.signInAction")}
                    size="lg"
                    loading={busy}
                    disabled={!emailValid || !passwordValid || (intent === "signUp" && !nameValid)}
                    onPress={() => void submitPassword()}
                  />
                </View>
                {intent === "signUp" ? (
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
                      {tr("signIn.passwordNote")}
                    </Text>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => switchIntent(intent === "signIn" ? "signUp" : "signIn")}
                  style={{ alignSelf: "center" }}
                >
                  <Text variant="label" color="link">
                    {tr(intent === "signIn" ? "signIn.switchToSignUp" : "signIn.switchToSignIn")}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={{ gap: t.spacing.md }}>
                  {method === "emailOtp" ? (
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
                    <Notice tone="destructive" title={errorTitle}>
                      {error}
                    </Notice>
                  ) : null}
                  <Button
                    title={tr("signIn.sendCode")}
                    size="lg"
                    loading={busy}
                    disabled={method === "emailOtp" ? !emailValid : !mobileValid}
                    onPress={() => void sendCode()}
                  />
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
            )}
          </>
        ) : step === "otp" ? (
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
              <Notice tone="destructive" title={errorTitle}>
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
                <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={() => void resendCode()}>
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
        ) : step === "forgot" ? (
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
                if (emailValid) void requestReset();
              }}
            />
            {error ? (
              <Notice tone="destructive" title={errorTitle}>
                {error}
              </Notice>
            ) : null}
            <Button title={tr("signIn.sendResetCode")} size="lg" loading={busy} disabled={!emailValid} onPress={() => void requestReset()} />
            <Pressable accessibilityRole="button" hitSlop={8} onPress={backToEnter} style={{ alignSelf: "center" }}>
              <Text variant="caption" color="muted">
                {tr("signIn.backToSignIn")}
              </Text>
            </Pressable>
          </View>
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
              />
            </View>
            <Input
              label={tr("signIn.newPassword")}
              value={newPassword}
              onChangeText={(v) => {
                setNewPassword(v);
                if (error) setError(null);
              }}
              placeholder={tr("signIn.passwordPlaceholder")}
              secureTextEntry={!showNewPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => void submitReset()}
              rightAccessory={<PasswordToggle shown={showNewPassword} onPress={() => setShowNewPassword((s) => !s)} />}
            />
            {error ? (
              <Notice tone="destructive" title={errorTitle}>
                {error}
              </Notice>
            ) : null}
            <Button
              title={tr("signIn.resetAction")}
              size="lg"
              loading={verifying}
              disabled={code.length !== OTP_LENGTH || !newPasswordValid}
              onPress={() => void submitReset()}
            />
            <View style={{ alignItems: "center", gap: t.spacing.sm }}>
              {cooldown > 0 ? (
                <Text variant="label" color="muted">
                  {tr("signIn.resendIn", { seconds: cooldown })}
                </Text>
              ) : (
                <Pressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={() => void resendCode()}>
                  <Text variant="label" color="link">
                    {tr("signIn.resend")}
                  </Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" hitSlop={8} onPress={backToEnter}>
                <Text variant="caption" color="muted">
                  {tr("signIn.backToSignIn")}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: TranslationKey }[];
  onChange: (value: T) => void;
}) {
  const t = useAppTheme();
  const tr = useTranslation();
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
        const active = o.value === value;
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
              paddingHorizontal: 4,
              backgroundColor: active ? t.colors.accent : "transparent",
            }}
          >
            <Text
              variant="label"
              color={active ? "accentForeground" : "muted"}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontWeight: "600" }}
            >
              {tr(o.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function PasswordToggle({ shown, onPress }: { shown: boolean; onPress: () => void }) {
  const tr = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr(shown ? "signIn.hidePassword" : "signIn.showPassword")}
      hitSlop={8}
      onPress={onPress}
      style={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}
    >
      <Icon name={shown ? "eyeOff" : "eye"} size={20} color="muted" />
    </Pressable>
  );
}
