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
import { num, urgencyLabel, urgencyLabels, type Urgency } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import { pickImageFromLibrary, uploadMedia, type PickedFile } from "@/lib/media";
import { startCapture, useCaptureResult } from "@/stores/capture";

const urgencyHintKeys: Record<Urgency, TranslationKey> = {
  line_down: "requestTab.urgencyHintLineDown",
  urgent: "requestTab.urgencyHintUrgent",
  planned: "requestTab.urgencyHintPlanned",
};

const MAX_PHOTOS = 4;

type LocalPhoto = PickedFile & { key: string };

/** One screen, one required field. Everything else helps matching but is optional. */
function NewRequestScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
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
      setAttachError(e instanceof Error ? e.message : tr("requestTab.couldntOpenGallery"));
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
      setAttachError(e instanceof Error ? e.message : tr("requestTab.couldntSendRequestTryAgain"));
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
          <Text variant="title">{tr("requestTab.title")}</Text>
          <Text color="muted">{tr("requestTab.subtitle")}</Text>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <Text variant="label">{tr("requestTab.howUrgent")}</Text>
          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
            {(Object.keys(urgencyLabels) as Urgency[]).map((u) => (
              <Chip key={u} label={urgencyLabel(u)} selected={urgency === u} onPress={() => setUrgency(u)} />
            ))}
          </View>
          <Text variant="caption" color="muted">
            {tr(urgencyHintKeys[urgency])}
          </Text>
        </View>

        <Input label={tr("requestTab.partName")} value={title} onChangeText={setTitle} placeholder={tr("requestTab.partNamePlaceholder")} />
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input label={tr("requestTab.partNumber")} value={partNumber} onChangeText={setPartNumber} placeholder={tr("common.optional")} autoCapitalize="characters" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label={tr("requestTab.brand")} value={brand} onChangeText={setBrand} placeholder={tr("common.optional")} />
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
          <Text variant="label" style={{ flex: 1 }}>
            {tr("requestTab.quantity")}
          </Text>
          <Button title="−" variant="secondary" size="sm" disabled={qty <= 1} onPress={() => setQty(qty - 1)} />
          <Text variant="heading" style={{ minWidth: 32, textAlign: "center" }}>
            {num(qty)}
          </Text>
          <Button title="+" variant="secondary" size="sm" onPress={() => setQty(qty + 1)} />
        </View>

        <Input label={tr("requestTab.notesOptional")} value={notes} onChangeText={setNotes} placeholder={tr("requestTab.notesPlaceholder")} multiline style={{ minHeight: 80, textAlignVertical: "top" }} />

        <View style={{ gap: t.spacing.sm }}>
          <View style={{ gap: t.spacing.xxs }}>
            <Text variant="label">{tr("requestTab.photoVoiceOptional")}</Text>
            <Text variant="caption" color="muted">
              {tr("requestTab.photoVoiceHint")}
            </Text>
          </View>

          {photos.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
              {photos.map((photo) => (
                <View key={photo.key}>
                  <Image source={{ uri: photo.uri }} style={{ width: 108, height: 108, borderRadius: t.radius.lg, backgroundColor: t.colors.default }} contentFit="cover" />
                  <Pressable
                    accessibilityLabel={tr("requestTab.removePhotoA11y")}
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
                {tr("requestTab.voiceNoteAttached")}
              </Text>
              <Button title={tr("common.remove")} size="sm" variant="secondary" onPress={() => setVoice(null)} />
            </Card>
          )}

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
            <Button title={tr("requestTab.camera")} variant="secondary" size="sm" disabled={photos.length >= MAX_PHOTOS || busy} onPress={openCamera} />
            <Button title={tr("requestTab.gallery")} variant="secondary" size="sm" disabled={photos.length >= MAX_PHOTOS || busy} onPress={() => void addFromLibrary()} />
            <Button title={voice ? tr("requestTab.reRecordVoiceNote") : tr("requestTab.voiceNote")} variant="secondary" size="sm" disabled={busy} onPress={openRecorder} />
          </View>
        </View>

        <Switch checked={equivalents} onCheckedChange={setEquivalents}>
          <Switch.Content>
            <Switch.Label>{tr("requestTab.equivalentOk")}</Switch.Label>
            <Switch.Description>{tr("requestTab.equivalentDesc")}</Switch.Description>
          </Switch.Content>
          <Switch.Track>
            <Switch.Thumb />
          </Switch.Track>
        </Switch>

        {error && (
          <Notice tone="destructive" title={tr("requestTab.couldntSendRequest")}>
            {error}
          </Notice>
        )}
        <Button title={urgency === "line_down" ? tr("requestTab.alertSellersNow") : tr("requestTab.sendRequest")} size="lg" loading={busy} disabled={title.trim().length < 2} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

export default function NewRequest() {
  const viewer = useViewer();
  const t = useAppTheme();
  const tr = useTranslation();
  if (viewer.ready) return <NewRequestScreen />;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.colors.background }}>
      <SignInPrompt icon="add" title={tr("requestTab.signInTitle")} body={tr("requestTab.signInBody")} />
    </SafeAreaView>
  );
}
