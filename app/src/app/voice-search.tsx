import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { router } from "expo-router";
import { requestRecordingPermissionsAsync, useAudioStream } from "expo-audio";
import { models, useSpeechToText, useVoiceActivityDetector } from "react-native-executorch";
import { Card, Icon, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { useAppTheme } from "@/theme";
import { useEffectiveLocale, useTranslation } from "@/lib/i18n";
import { MAX_CAPTURE_SEC, WHISPER_RATE, cleanTranscript, concatChunks, peak, resampleTo16k, toMono, whisperLanguage } from "@/lib/voice-search";

/**
 * Voice → text search. Whisper Tiny runs on-device with FSMN-VAD deciding when the
 * speaker started and stopped, so the user just talks and the search runs itself.
 * The transcript opens the normal text search, which also does the semantic matching.
 */
export default function VoiceSearchScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const language = whisperLanguage(useEffectiveLocale());

  const stt = useSpeechToText(models.speechToText.WHISPER.BASE.DEFAULT);
  const vad = useVoiceActivityDetector(models.voiceActivityDetection.FSMN_VAD.DEFAULT);

  const [phase, setPhase] = useState<"idle" | "listening" | "processing">("idle");
  const [heard, setHeard] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The stream's onBuffer callback is fixed at mount, so it reads the latest
  // functions and capture state through refs instead of stale closures.
  const vadRef = useRef(vad.detectVoiceOnStream);
  const transcribeRef = useRef(stt.transcribe);
  useEffect(() => {
    vadRef.current = vad.detectVoiceOnStream;
    transcribeRef.current = stt.transcribe;
  });

  const chunks = useRef<Float32Array[]>([]);
  const samples = useRef(0);
  const capturing = useRef(false);
  const finishing = useRef(false);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rate = useRef(WHISPER_RATE);

  const { stream } = useAudioStream({
    sampleRate: WHISPER_RATE,
    channels: 1,
    encoding: "float32",
    onBuffer: (buffer) => {
      if (!capturing.current) return;
      rate.current = buffer.sampleRate;
      const mono = toMono(buffer.data, buffer.channels);
      chunks.current.push(mono);
      samples.current += mono.length;

      const event = vadRef.current?.(mono, { detectionMargin: 300 });
      if (event === "speechStart") setHeard(true);
      if (event === "speechEnd" || samples.current >= MAX_CAPTURE_SEC * WHISPER_RATE) {
        // Let the last words land in the buffer before closing.
        if (!endTimer.current) endTimer.current = setTimeout(() => void finish(), 500);
      }
    },
  });

  const ready = stt.isReady && vad.isReady;

  async function finish() {
    if (finishing.current) return;
    finishing.current = true;
    capturing.current = false;
    if (endTimer.current) clearTimeout(endTimer.current);
    endTimer.current = null;
    try {
      stream.stop();
    } catch {
      // already stopped
    }
    setPhase("processing");

    const waveform = resampleTo16k(concatChunks(chunks.current), rate.current);
    chunks.current = [];
    samples.current = 0;

    if (waveform.length < WHISPER_RATE * 0.3 || peak(waveform) < 0.004) {
      finishing.current = false;
      setPhase("idle");
      setProblem(tr("voiceSearch.didntHear"));
      return;
    }

    try {
      const transcript = cleanTranscript(await transcribeRef.current!(waveform, { language }));
      if (!transcript) {
        setProblem(tr("voiceSearch.didntHear"));
        setPhase("idle");
        return;
      }
      router.replace({ pathname: "/search", params: { q: transcript } });
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : String(cause));
      setPhase("idle");
    } finally {
      finishing.current = false;
    }
  }

  async function start() {
    setProblem(null);
    setHeard(false);
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setProblem(tr("errors.micAccessOffSettings"));
      return;
    }
    chunks.current = [];
    samples.current = 0;
    capturing.current = true;
    vad.resetStream?.();
    setPhase("listening");
    try {
      await stream.start();
    } catch (cause) {
      capturing.current = false;
      setPhase("idle");
      setProblem(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const progress = Math.min(stt.downloadProgress, vad.downloadProgress);

  return (
    <Screen header={<ScreenHeader title={tr("voiceSearch.title")} />} style={{ gap: t.spacing.lg }}>
      {stt.error || vad.error ? (
        <Notice tone="destructive" title={tr("voiceSearch.modelError")}>
          {(stt.error ?? vad.error)!.message}
        </Notice>
      ) : !ready ? (
        <Card style={{ alignItems: "center", gap: t.spacing.md, paddingVertical: t.spacing["2xl"] }}>
          <ActivityIndicator color={t.colors.accent} size="large" />
          <Text variant="label">{tr("voiceSearch.preparing")}</Text>
          <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
            {tr("voiceSearch.preparingBody", { progress: Math.round(progress) })}
          </Text>
        </Card>
      ) : (
        <>
          <Card style={{ alignItems: "center", gap: t.spacing.md, paddingVertical: t.spacing["2xl"] }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={phase === "listening" ? tr("voiceSearch.stopA11y") : tr("voiceSearch.startA11y")}
              disabled={phase === "processing"}
              onPress={() => (phase === "listening" ? void finish() : phase === "idle" ? void start() : undefined)}
              style={{
                width: 96,
                height: 96,
                borderRadius: 48,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: phase === "listening" ? t.colors.accent : t.colors.default,
                borderWidth: 2,
                borderColor: phase === "listening" ? t.colors.accent : t.colors.border,
                opacity: phase === "processing" ? 0.5 : 1,
              }}
            >
              {phase === "processing" ? <ActivityIndicator color={t.colors.accent} /> : <Icon name="mic" size={40} color={phase === "listening" ? "background" : "foreground"} />}
            </Pressable>
            <Text variant="heading" style={{ textAlign: "center" }}>
              {phase === "listening" ? (heard ? tr("voiceSearch.hearing") : tr("voiceSearch.speak")) : phase === "processing" ? tr("voiceSearch.processing") : tr("voiceSearch.tapToSpeak")}
            </Text>
            <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
              {phase === "listening" ? tr("voiceSearch.listeningBody") : phase === "processing" ? tr("voiceSearch.processingBody") : tr("voiceSearch.idleBody")}
            </Text>
          </Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
            <Icon name="shield" size={16} color="muted" />
            <Text variant="caption" color="muted" style={{ flex: 1 }}>
              {tr("voiceSearch.private")}
            </Text>
          </View>
        </>
      )}

      {problem ? (
        <Notice tone="warning" title={tr("voiceSearch.problemTitle")}>
          {problem}
        </Notice>
      ) : null}
    </Screen>
  );
}
