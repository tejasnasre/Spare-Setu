import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { signIn, signUp } from "@/lib/auth-client";
import { useAppTheme } from "@/theme";
import { Button, Icon, Input, Notice, Screen, Text } from "@/components/ui";

/** One screen for sign in and sign up: toggle instead of navigating. */
export default function AuthScreen() {
  const t = useAppTheme();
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
    if (res.error) return setError(res.error.message ?? "Could not continue");
    if (mode === "up") setSent(true);
  }

  if (sent)
    return (
      <Screen style={{ justifyContent: "center", gap: t.spacing.lg }}>
        <Icon name="check" size={48} color="success" />
        <Text variant="title">Check your email</Text>
        <Text color="muted">We sent a verification link to {email}. Open it, then sign in here.</Text>
        <Button title="Back to sign in" onPress={() => (setSent(false), setMode("in"))} />
      </Screen>
    );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen scroll style={{ justifyContent: "center", gap: t.spacing.lg }}>
        <View style={{ gap: t.spacing.xs }}>
          <Text variant="display">Spare Setu</Text>
          <Text color="muted">Spare parts from businesses near you, fast.</Text>
        </View>
        {mode === "up" && <Input label="Your name" value={name} onChangeText={setName} autoComplete="name" />}
        <Input label="Work email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Input
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          placeholder={mode === "up" ? "At least 10 characters" : undefined}
          onSubmitEditing={submit}
        />
        {error && <Notice tone="destructive" title={mode === "in" ? "Couldn't sign in" : "Couldn't create account"}>{error}</Notice>}
        <Button
          title={mode === "in" ? "Sign in" : "Create account"}
          size="lg"
          loading={busy}
          disabled={!email || password.length < (mode === "up" ? 10 : 1) || (mode === "up" && !name)}
          onPress={submit}
        />
        <Pressable onPress={() => (setMode(mode === "in" ? "up" : "in"), setError(null))} style={{ alignSelf: "center", padding: t.spacing.sm }}>
          <Text color="link" variant="label">
            {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
          </Text>
        </Pressable>
      </Screen>
    </KeyboardAvoidingView>
  );
}
