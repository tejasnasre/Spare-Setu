import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import { models, useOpticalCharacterRecognizer, type OcrDetection } from "react-native-executorch";
import { Button, Card, Icon, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { pickOcrImage, type OcrImage } from "@/lib/ocr";
import { linesToDrafts } from "@/lib/inventory-parse";
import { useInventoryDraftStore } from "@/stores/inventory-draft";
import { useAppTheme } from "@/theme";

const MODEL = models.ocr.PADDLE.PPOCRV6_SMALL.DEFAULT;
const COPY_FEEDBACK_MS = 1800;

/**
 * Photo → text, entirely on-device. The model downloads once (cached by the
 * library), then every scan runs offline: useful for reading part numbers,
 * nameplates and delivery notes without sending photos anywhere.
 */
export default function OcrScreen() {
  const t = useAppTheme();
  const { for: forParam } = useLocalSearchParams<{ for?: string }>();
  const inventoryMode = forParam === "inventory";
  const ocr = useOpticalCharacterRecognizer(MODEL);

  const [image, setImage] = useState<OcrImage | null>(null);
  const [lines, setLines] = useState<OcrDetection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<"camera" | "library" | null>(null);
  const [busy, setBusy] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [copied, setCopied] = useState<"all" | number | null>(null);

  const { recognizeCharacters, isReady: modelReady, error: modelFailure, downloadProgress: downloadPercent } = ocr;

  // Guards against stale results landing after a newer pick or an unmount.
  const runId = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      runId.current += 1;
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const recognize = useCallback(
    async (photo: OcrImage) => {
      if (!recognizeCharacters) return;
      const id = ++runId.current;
      setBusy(true);
      setError(null);
      setLines(null);
      setLatency(null);
      setCopied(null);
      const started = Date.now();
      try {
        const found = await recognizeCharacters(photo.buffer, { confidenceThreshold: 0.5 });
        if (runId.current !== id) return;
        setLines(found);
        setLatency(Date.now() - started);
      } catch (cause) {
        if (runId.current !== id) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (runId.current === id) setBusy(false);
      }
    },
    [recognizeCharacters],
  );

  const pick = async (source: "camera" | "library") => {
    if (picking || busy) return;
    setPicking(source);
    setError(null);
    try {
      const photo = await pickOcrImage(source);
      if (!photo) return;
      setImage(photo);
      void recognize(photo);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPicking(null);
    }
  };

  const copy = async (target: "all" | number, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopied(target);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), COPY_FEEDBACK_MS);
  };

  const downloadProgress = Math.round(downloadPercent);
  const modelError = modelFailure?.message;
  const parsedDrafts = inventoryMode && lines ? linesToDrafts(lines) : [];

  return (
    <Screen scroll header={<ScreenHeader title={inventoryMode ? "Read register" : "Scan text"} />} style={{ gap: t.spacing.lg }}>
      {modelError ? (
        <Notice tone="destructive" title="Couldn't load the OCR model">
          {modelError}
        </Notice>
      ) : !modelReady ? (
        <Card style={{ gap: t.spacing.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            <ActivityIndicator color={t.colors.accent} />
            <Text variant="label" style={{ flex: 1 }}>
              Downloading the OCR model once
            </Text>
            <Text variant="label" color="muted">
              {downloadProgress}%
            </Text>
          </View>
          <View style={{ height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: t.colors.default }}>
            <View
              style={{
                width: `${Math.min(100, Math.max(2, downloadProgress))}%`,
                height: "100%",
                borderRadius: 3,
                backgroundColor: t.colors.accent,
              }}
            />
          </View>
          <Text variant="caption" color="muted">
            Cached on this phone. Every scan after this runs offline.
          </Text>
        </Card>
      ) : null}

      {error ? (
        <Notice tone="destructive" title="Something went wrong">
          {error}
        </Notice>
      ) : null}

      {image ? (
        <View style={{ borderRadius: t.radius.lg, overflow: "hidden", backgroundColor: t.colors.default }}>
          <Image
            source={{ uri: image.uri }}
            style={{ width: "100%", aspectRatio: image.width / image.height }}
            contentFit="contain"
            accessibilityLabel="Photo being scanned"
          />
        </View>
      ) : (
        <Card style={{ alignItems: "center", gap: t.spacing.sm, paddingVertical: t.spacing["2xl"] }}>
          <Icon name="scan" size={36} color="muted" />
          <Text variant="heading">{inventoryMode ? "Photograph your stock register" : "Point at a label"}</Text>
          <Text color="muted" style={{ textAlign: "center" }}>
            {inventoryMode
              ? "Read item names, part numbers and quantities from a printed or handwritten list, then review before saving to stock."
              : "Photograph a part number, nameplate or invoice and read the text right here on the phone."}
          </Text>
        </Card>
      )}

      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <Button
          title="Take photo"
          onPress={() => void pick("camera")}
          loading={picking === "camera"}
          disabled={!modelReady || !!picking || busy}
          style={{ flex: 1 }}
        />
        <Button
          title="Choose photo"
          variant="secondary"
          onPress={() => void pick("library")}
          loading={picking === "library"}
          disabled={!modelReady || !!picking || busy}
          style={{ flex: 1 }}
        />
      </View>

      {busy ? (
        <Card style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
          <ActivityIndicator color={t.colors.accent} />
          <Text color="muted">Reading text…</Text>
        </Card>
      ) : lines ? (
        lines.length > 0 ? (
          <Card style={{ gap: t.spacing.md }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: t.spacing.sm }}>
              <Text variant="heading">Text found</Text>
              <Text variant="caption" color="muted">
                {lines.length} line{lines.length === 1 ? "" : "s"}
                {latency != null ? ` · ${latency} ms` : ""}
              </Text>
            </View>

            <View>
              {lines.map((line, index) => (
                <Pressable
                  key={`${index}-${line.text}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Copy “${line.text}”, ${Math.round(line.confidence * 100)} percent confidence`}
                  onPress={() => void copy(index, line.text)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: t.spacing.sm,
                    paddingVertical: t.spacing.sm,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: t.colors.border,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <View style={{ flex: 1, gap: t.spacing.xxs }}>
                    <Text selectable>{line.text}</Text>
                    <Text variant="caption" color="muted">
                      {Math.round(line.confidence * 100)}% confidence
                    </Text>
                  </View>
                  {copied === index ? <Icon name="check" size={18} color="success" /> : <Text variant="caption" color="muted">Copy</Text>}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Search for ${line.text}`}
                    hitSlop={8}
                    onPress={() => router.push({ pathname: "/search", params: { q: line.text } })}
                    style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: t.radius.full, backgroundColor: t.colors.fieldBackground }}
                  >
                    <Icon name="search" size={16} color="muted" />
                  </Pressable>
                </Pressable>
              ))}
            </View>

            <Button
              title={copied === "all" ? "Copied" : "Copy all text"}
              variant="secondary"
              onPress={() => void copy("all", lines.map((l) => l.text).join("\n"))}
            />
            {inventoryMode && (
              <View style={{ gap: t.spacing.xs }}>
                <Button
                  title={parsedDrafts.length ? `Use for inventory (${parsedDrafts.length} item${parsedDrafts.length === 1 ? "" : "s"})` : "No rows detected"}
                  disabled={!parsedDrafts.length}
                  onPress={() => {
                    useInventoryDraftStore.getState().setDrafts(parsedDrafts, "photo");
                    router.replace("/inventory/review");
                  }}
                />
                <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
                  You&apos;ll be able to edit names, part numbers and quantities before saving.
                </Text>
              </View>
            )}
          </Card>
        ) : (
          <Notice tone="warning" title="No readable text">
            Fill more of the frame with the label, steady the phone, and avoid glare on metal or plastic.
          </Notice>
        )
      ) : null}
    </Screen>
  );
}
