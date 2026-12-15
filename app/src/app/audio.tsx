import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  RecordingPresets,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { Button, Card, Screen, ScreenHeader, Text } from "@/components/ui";
import { enablePlaybackMode, enableRecordingMode, requestMicrophonePermission } from "@/lib/audio";
import { useCaptureStore } from "@/stores/capture";
import { useTranslation } from "@/lib/i18n";

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Voice note: record → stop → play back → hand back to the caller. */
export default function AudioScreen() {
  const tr = useTranslation();
  const { target } = useLocalSearchParams<{ target?: string }>();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [uri, setUri] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);

  const player = useAudioPlayer(uri ? { uri } : null);
  const playerStatus = useAudioPlayerStatus(player);

  useEffect(() => {
    requestMicrophonePermission().then((ok) => setDenied(!ok));
    enablePlaybackMode();
  }, []);

  const start = async () => {
    if (!(await requestMicrophonePermission())) return setDenied(true);
    await enableRecordingMode();
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  const stop = async () => {
    await recorder.stop();
    await enablePlaybackMode();
    setUri(recorder.uri);
  };

  const togglePlay = () => {
    if (playerStatus.playing) return player.pause();
    if (playerStatus.didJustFinish || playerStatus.currentTime >= playerStatus.duration) player.seekTo(0);
    player.play();
  };

  const useVoiceNote = () => {
    if (!uri) return;
    useCaptureStore.getState().finish({
      target: target ?? "any",
      kind: "audio",
      uri,
      name: `voice-note-${Date.now()}.m4a`,
      mimeType: "audio/mp4",
    });
    router.back();
  };

  return (
    <Screen header={<ScreenHeader title={tr("audio.title")} />} style={{ gap: 16 }}>
      {denied && (
        <Card>
          <Text color="danger">{tr("audio.micOff")}</Text>
          <Button title={tr("scan.openSettings")} size="sm" variant="secondary" onPress={() => Linking.openSettings()} />
        </Card>
      )}
      <Card style={{ alignItems: "center" }}>
        <Text variant="display">{fmt(recorderState.durationMillis)}</Text>
        <Text color="muted">{recorderState.isRecording ? tr("audio.recording") : uri ? tr("audio.recorded") : tr("audio.ready")}</Text>
      </Card>
      {recorderState.isRecording ? (
        <Button title={tr("audio.stop")} variant="danger" onPress={stop} />
      ) : (
        <Button title={uri ? tr("audio.recordAgain") : tr("audio.record")} onPress={start} disabled={denied} />
      )}
      {uri && !recorderState.isRecording && (
        <View style={{ gap: 8 }}>
          <Button title={playerStatus.playing ? tr("audio.pause") : tr("audio.play")} variant="secondary" onPress={togglePlay} />
          <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
            {fmt(playerStatus.currentTime * 1000)} / {fmt(playerStatus.duration * 1000)}
          </Text>
          <Button title={tr("audio.useVoiceNote")} onPress={useVoiceNote} />
        </View>
      )}
    </Screen>
  );
}
