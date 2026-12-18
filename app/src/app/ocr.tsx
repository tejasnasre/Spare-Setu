import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import { models, useOpticalCharacterRecognizer, type OcrDetection } from "react-native-executorch";
import { Button, Card, Icon, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { pickOcrImage, type OcrImage } from "@/lib/ocr";
import { linesToDrafts, type ParsedDraft } from "@/lib/inventory-parse";
import { api } from "@/lib/api";
import { useInventoryDraftStore } from "@/stores/inventory-draft";
import { useAppTheme } from "@/theme";
import { num } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";

const MODEL = models.ocr.PADDLE.PPOCRV6_SMALL.DEFAULT;
const COPY_FEEDBACK_MS = 1800;

/**
 * Photo → text, entirely on-device. The model downloads once (cached by the
 * library), then every scan runs offline: useful for reading part numbers,
 * nameplates and delivery notes without sending photos anywhere.
 */
export default function OcrScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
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
  const [aiItems, setAiItems] = useState<ParsedDraft[] | null>(null);
  const [aiParsing, setAiParsing] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);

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
      setAiItems(null);
      setAiParsing(false);
      setAiFailed(false);
      const started = Date.now();
      try {
        const found = await recognizeCharacters(photo.buffer, { confidenceThreshold: 0.5 });
        if (runId.current !== id) return;
        setLines(found);
        setLatency(Date.now() - started);
        if (inventoryMode && found.length) {
          // V3: ask the server AI to extract stock fields; fall back to the local parser on failure.
          setAiParsing(true);
          try {
            const res = await api<{ items: ParsedDraft[] }>("/v1/ai/inventory-parse", {
              body: { lines: found.map((l) => ({ text: l.text })) },
              timeoutMs: 32_000,
            });
            if (runId.current !== id) return;
            setAiItems(res.items);
          } catch {
            if (runId.current === id) setAiFailed(true);
          } finally {
            if (runId.current === id) setAiParsing(false);
          }
        }
      } catch (cause) {
        if (runId.current !== id) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (runId.current === id) setBusy(false);
      }
    },
    [recognizeCharacters, inventoryMode],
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
  const parsedDrafts: ParsedDraft[] = inventoryMode && lines ? (aiItems ?? linesToDrafts(lines)) : [];

  return (
    <Screen scroll header={<ScreenHeader title={inventoryMode ? tr("ocr.titleInventory") : tr("ocr.titleScan")} />} style={{ gap: t.spacing.lg }}>
      {modelError ? (
        <Notice tone="destructive" title={tr("ocr.modelFailed")}>
          {modelError}
        </Notice>
      ) : !modelReady ? (
        <Card style={{ gap: t.spacing.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            <ActivityIndicator color={t.colors.accent} />
            <Text variant="label" style={{ flex: 1 }}>
              {tr("ocr.downloadingModel")}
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
            {tr("ocr.downloadHint")}
          </Text>
        </Card>
      ) : null}

      {error ? (
        <Notice tone="destructive" title={tr("ocr.somethingWentWrong")}>
          {error}
        </Notice>
      ) : null}

      {image ? (
        <View style={{ borderRadius: t.radius.lg, overflow: "hidden", backgroundColor: t.colors.default }}>
          <Image
            source={{ uri: image.uri }}
            style={{ width: "100%", aspectRatio: image.width / image.height }}
            contentFit="contain"
            accessibilityLabel={tr("ocr.photoBeingScannedA11y")}
          />
        </View>
      ) : (
        <Card style={{ alignItems: "center", gap: t.spacing.sm, paddingVertical: t.spacing["2xl"] }}>
          <Icon name="scan" size={36} color="muted" />
          <Text variant="heading">{inventoryMode ? tr("ocr.headingInventory") : tr("ocr.headingScan")}</Text>
          <Text color="muted" style={{ textAlign: "center" }}>
            {inventoryMode ? tr("ocr.bodyInventory") : tr("ocr.bodyScan")}
          </Text>
        </Card>
      )}

      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <Button
          title={tr("ocr.takePhoto")}
          onPress={() => void pick("camera")}
          loading={picking === "camera"}
          disabled={!modelReady || !!picking || busy}
          style={{ flex: 1 }}
        />
        <Button
          title={tr("ocr.choosePhoto")}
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
          <Text color="muted">{tr("ocr.readingText")}</Text>
        </Card>
      ) : lines ? (
        lines.length > 0 ? (
          <Card style={{ gap: t.spacing.md }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: t.spacing.sm }}>
              <Text variant="heading">{tr("ocr.textFound")}</Text>
              <Text variant="caption" color="muted">
                {tr(lines.length === 1 ? "ocr.linesCount_one" : "ocr.linesCount_other", { count: num(lines.length) })}
                {latency != null ? tr("ocr.latencySuffix", { ms: num(latency) }) : ""}
              </Text>
            </View>

            <View>
              {lines.map((line, index) => (
                <Pressable
                  key={`${index}-${line.text}`}
                  accessibilityRole="button"
                  accessibilityLabel={tr("ocr.copyLineA11y", { text: line.text, confidence: num(Math.round(line.confidence * 100)) })}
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
                      {tr("ocr.confidence", { confidence: num(Math.round(line.confidence * 100)) })}
                    </Text>
                  </View>
                  {copied === index ? <Icon name="check" size={18} color="success" /> : <Text variant="caption" color="muted">{tr("ocr.copy")}</Text>}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr("ocr.searchForA11y", { text: line.text })}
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
              title={copied === "all" ? tr("ocr.copied") : tr("ocr.copyAllText")}
              variant="secondary"
              onPress={() => void copy("all", lines.map((l) => l.text).join("\n"))}
            />
            {inventoryMode && (
              <View style={{ gap: t.spacing.xs }}>
                {aiParsing && (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: t.spacing.sm }}>
                    <ActivityIndicator color={t.colors.accent} />
                    <Text variant="caption" color="muted">
                      {tr("ocr.aiParsing")}
                    </Text>
                  </View>
                )}
                {aiFailed && (
                  <Notice tone="warning" title={tr("ocr.aiFallback")} />
                )}
                <Button
                  title={
                    aiParsing
                      ? tr("ocr.aiParsing")
                      : parsedDrafts.length
                        ? tr(parsedDrafts.length === 1 ? "ocr.useForInventory_one" : "ocr.useForInventory_other", { count: num(parsedDrafts.length) })
                        : tr("ocr.noRowsDetected")
                  }
                  disabled={aiParsing || !parsedDrafts.length}
                  onPress={() => {
                    useInventoryDraftStore.getState().setDrafts(parsedDrafts, "photo");
                    router.replace("/inventory/review");
                  }}
                />
                <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
                  {aiItems && !aiParsing ? tr("ocr.aiExtracted") : tr("ocr.editHint")}
                </Text>
              </View>
            )}
          </Card>
        ) : (
          <Notice tone="warning" title={tr("ocr.noReadableTextTitle")}>
            {tr("ocr.noReadableTextBody")}
          </Notice>
        )
      ) : null}
    </Screen>
  );
}
