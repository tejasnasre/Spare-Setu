import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { router } from "expo-router";
import { signIn, signUp } from "@/lib/auth-client";
import { useAppTheme } from "@/theme";
import { Button, Icon, Input, Notice, Screen, Text } from "@/components/ui";
import { useTranslation } from "@/lib/i18n";

/**
 * Modal sign in / sign up, opened only when an action needs an account.
 * On success the auth guard removes this route and the user is back where they were.
 */
export default function SignIn() {
  const t = useAppTheme();
  const tr = useTranslation();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    const res =
      mode === "in"
        ? await signIn.email({ email: email.trim(), password })
        : await signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL: "sparesetu://" });
    setBusy(false);
    if (res.error) return setError(res.error.message ?? tr("signIn.couldNotContinue"));
    if (mode === "up") setSent(true);
  }

  if (sent)
    return (
      <Screen style={{ justifyContent: "center", gap: t.spacing.lg }}>
        <Icon name="check" size={48} color="success" />
        <Text variant="title">{tr("signIn.checkEmail")}</Text>
        <Text color="muted">{tr("signIn.checkEmailBody", { email })}</Text>
        <Button title={tr("signIn.backToSignIn")} onPress={() => (setSent(false), setMode("in"))} />
      </Screen>
    );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen scroll style={{ justifyContent: "center", gap: t.spacing.lg }}>
        <Pressable accessibilityLabel={tr("signIn.closeA11y")} hitSlop={12} onPress={() => router.back()} style={{ alignSelf: "flex-end" }}>
          <Icon name="close" />
        </Pressable>
        <View style={{ gap: t.spacing.xs }}>
          <Text variant="display">Spare Setu</Text>
          <Text color="muted">{tr("signIn.tagline")}</Text>
        </View>
        {mode === "up" && <Input label={tr("signIn.yourName")} value={name} onChangeText={setName} autoComplete="name" />}
        <Input label={tr("signIn.workEmail")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Input
          label={tr("signIn.password")}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          placeholder={mode === "up" ? tr("signIn.passwordHint") : undefined}
          onSubmitEditing={submit}
        />
        {error && <Notice tone="destructive" title={mode === "in" ? tr("signIn.couldntSignIn") : tr("signIn.couldntCreateAccount")}>{error}</Notice>}
        <Button
          title={mode === "in" ? tr("signIn.signIn") : tr("signIn.createAccount")}
          size="lg"
          loading={busy}
          disabled={!email || password.length < (mode === "up" ? 10 : 1) || (mode === "up" && !name)}
          onPress={submit}
        />
        <Pressable onPress={() => (setMode(mode === "in" ? "up" : "in"), setError(null))} style={{ alignSelf: "center", padding: t.spacing.sm }}>
          <Text color="link" variant="label">
            {mode === "in" ? tr("signIn.newHereCreate") : tr("signIn.haveAccountSignIn")}
          </Text>
        </Pressable>
      </Screen>
    </KeyboardAvoidingView>
  );
}
