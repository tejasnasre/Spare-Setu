import { useCallback, useState } from "react";
import { useViewer } from "@/lib/session";
import { SignInPrompt } from "@/components/shop/catalog";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Button, Card, Chip, Icon, Input, Notice, Screen, Switch, Text } from "@/components/ui";
import { useCreateRequest } from "@/lib/queries";
import { urgencyLabels, type Urgency } from "@/lib/format";
import { pickImageFromLibrary, uploadMedia, type PickedFile } from "@/lib/media";
import { startCapture, useCaptureResult } from "@/stores/capture";

const urgencyHints: Record<Urgency, string> = {
  line_down: "Alerts sellers within 30 km right away",
  urgent: "Within 24 hours",
  planned: "No rush, wider search",
};

const MAX_PHOTOS = 4;

type LocalPhoto = PickedFile & { key: string };

/** One screen, one required field. Everything else helps matching but is optional. */
function NewRequestScreen() {
  const t = useAppTheme();
  const p = useLocalSearchParams<{ title?: string; partNumber?: string; urgency?: Urgency }>();
  const [title, setTitle] = useState("");
  const [partNumber, setPartNumber] = useState("");
  const [brand, setBrand] = useState("");
  const [qty, setQty] = useState(1);
  const [urgency, setUrgency] = useState<Urgency>("urgent");
  const [notes, setNotes] = useState("");
  const [equivalents, setEquivalents] = useState(true);
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [voice, setVoice] = useState<PickedFile | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const create = useCreateRequest();

  useCaptureResult(
    "request-photo",
    useCallback((r) => {
      setAttachError(null);
      setPhotos((prev) => (prev.length >= MAX_PHOTOS ? prev : [...prev, { key: `${Date.now()}-${prev.length}`, uri: r.uri, name: r.name, mimeType: r.mimeType }]));
    }, []),
  );
  useCaptureResult(
    "request-audio",
    useCallback((r) => {
      setAttachError(null);
      setVoice({ uri: r.uri, name: r.name, mimeType: r.mimeType });
    }, []),
  );

  // Prefill from Home/Search links; adjust during render when params change.
  const sig = `${p.title}|${p.partNumber}|${p.urgency}`;
  const [lastSig, setLastSig] = useState("");
  if (sig !== lastSig) {
    setLastSig(sig);
    if (p.title) setTitle(p.title);
    if (p.partNumber) setPartNumber(p.partNumber);
    if (p.urgency && p.urgency in urgencyLabels) setUrgency(p.urgency);
  }

  async function addFromLibrary() {
    if (photos.length >= MAX_PHOTOS) return;
    setAttachError(null);
    try {
      const picked = await pickImageFromLibrary();
      if (picked) setPhotos((prev) => [...prev, { key: `${Date.now()}-${prev.length}`, ...picked }]);
    } catch (e) {
      setAttachError(e instanceof Error ? e.message : "Couldn't open the gallery.");
    }
  }

  function openCamera() {
    if (photos.length >= MAX_PHOTOS) return;
    startCapture("request-photo");
    router.push({ pathname: "/camera", params: { target: "request-photo" } });
  }

  function openRecorder() {
    startCapture("request-audio");
    router.push({ pathname: "/audio", params: { target: "request-audio" } });
  }

  async function submit() {
    setAttachError(null);
    setUploading(true);
    create.reset();
    try {
      const images = await Promise.all(photos.map((photo) => uploadMedia({ uri: photo.uri, name: photo.name, mimeType: photo.mimeType }, "request_image")));
      const audio = voice ? await uploadMedia(voice, "request_audio") : null;
      const mediaIds = [...images.map((m) => m.id), ...(audio ? [audio.id] : [])];
      const res = await create.mutateAsync({
        title: title.trim(),
        rawPartNumber: partNumber.trim() || undefined,
        brandText: brand.trim() || undefined,
        quantity: qty,
        urgency,
        description: notes.trim() || undefined,
        acceptEquivalents: equivalents,
        mediaIds: mediaIds.length ? mediaIds : undefined,
      });
      setTitle("");
      setPartNumber("");
      setBrand("");
      setNotes("");
      setQty(1);
      setPhotos([]);
      setVoice(null);
      router.push(`/requests/${res.request.id}`);
    } catch (e) {
      setAttachError(e instanceof Error ? e.message : "Couldn't send request. Try again.");
    } finally {
      setUploading(false);
    }
  }

  const busy = uploading || create.isPending;
  const error = attachError ?? create.error?.message;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen scroll style={{ gap: t.spacing.lg }}>
        <View style={{ gap: t.spacing.xs }}>
          <Text variant="title">What part do you need?</Text>
          <Text color="muted">Nearby sellers get alerted and send you offers.</Text>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <Text variant="label">How urgent?</Text>
          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
            {(Object.keys(urgencyLabels) as Urgency[]).map((u) => (
              <Chip key={u} label={urgencyLabels[u]} selected={urgency === u} onPress={() => setUrgency(u)} />
            ))}
          </View>
          <Text variant="caption" color="muted">
            {urgencyHints[urgency]}
          </Text>
        </View>

        <Input label="Part name" value={title} onChangeText={setTitle} placeholder="e.g. Conveyor bearing, 25 mm bore" />
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input label="Part number" value={partNumber} onChangeText={setPartNumber} placeholder="Optional" autoCapitalize="characters" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Brand" value={brand} onChangeText={setBrand} placeholder="Optional" />
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
          <Text variant="label" style={{ flex: 1 }}>
            Quantity
          </Text>
          <Button title="−" variant="secondary" size="sm" disabled={qty <= 1} onPress={() => setQty(qty - 1)} />
          <Text variant="heading" style={{ minWidth: 32, textAlign: "center" }}>
            {qty}
          </Text>
          <Button title="+" variant="secondary" size="sm" onPress={() => setQty(qty + 1)} />
        </View>

        <Input label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="Machine, size, equivalent OK…" multiline style={{ minHeight: 80, textAlignVertical: "top" }} />

        <View style={{ gap: t.spacing.sm }}>
          <View style={{ gap: t.spacing.xxs }}>
            <Text variant="label">Photo or voice note (optional)</Text>
            <Text variant="caption" color="muted">
              Show the old part or label, or just say what you need.
            </Text>
          </View>

          {photos.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
              {photos.map((photo) => (
                <View key={photo.key}>
                  <Image source={{ uri: photo.uri }} style={{ width: 108, height: 108, borderRadius: t.radius.lg, backgroundColor: t.colors.default }} contentFit="cover" />
                  <Pressable
                    accessibilityLabel="Remove photo"
                    hitSlop={8}
                    onPress={() => setPhotos((prev) => prev.filter((x) => x.key !== photo.key))}
                    style={{ position: "absolute", top: 6, right: 6, width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.background }}
                  >
                    <Icon name="close" size={16} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}

          {voice && (
            <Card style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm, padding: t.spacing.md }}>
              <Icon name="mic" size={20} color="accent" />
              <Text variant="label" style={{ flex: 1 }}>
                Voice note attached
              </Text>
              <Button title="Remove" size="sm" variant="secondary" onPress={() => setVoice(null)} />
            </Card>
          )}

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
            <Button title="Camera" variant="secondary" size="sm" disabled={photos.length >= MAX_PHOTOS || busy} onPress={openCamera} />
            <Button title="Gallery" variant="secondary" size="sm" disabled={photos.length >= MAX_PHOTOS || busy} onPress={() => void addFromLibrary()} />
            <Button title={voice ? "Re-record voice note" : "Voice note"} variant="secondary" size="sm" disabled={busy} onPress={openRecorder} />
          </View>
        </View>

        <Switch checked={equivalents} onCheckedChange={setEquivalents}>
          <Switch.Content>
            <Switch.Label>Equivalent part OK</Switch.Label>
            <Switch.Description>Other brands with the same spec (e.g. FAG for SKF). More offers, faster.</Switch.Description>
          </Switch.Content>
          <Switch.Track>
            <Switch.Thumb />
          </Switch.Track>
        </Switch>

        {error && (
          <Notice tone="destructive" title="Couldn't send request">
            {error}
          </Notice>
        )}
        <Button title={urgency === "line_down" ? "Alert sellers now" : "Send request"} size="lg" loading={busy} disabled={title.trim().length < 2} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

export default function NewRequest() {
  const viewer = useViewer();
  const t = useAppTheme();
  if (viewer.ready) return <NewRequestScreen />;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <SignInPrompt icon="add" title="Can't find a part?" body="Sign in and post a request. Every seller nearby who deals in it gets alerted and sends you an offer." />
    </SafeAreaView>
  );
}
