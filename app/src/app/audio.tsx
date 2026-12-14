import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { Stack } from "expo-router";
import {
  RecordingPresets,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { Button, Card, Screen, Text } from "@/components/ui";
import { enablePlaybackMode, enableRecordingMode, requestMicrophonePermission } from "@/lib/audio";

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Voice note: record → stop → play back. */
export default function AudioScreen() {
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

  return (
    <Screen edges={["bottom"]} style={{ gap: 16 }}>
      <Stack.Screen options={{ title: "Voice note" }} />
      {denied && (
        <Card>
          <Text color="danger">Microphone access is off.</Text>
          <Button title="Open settings" size="sm" variant="secondary" onPress={() => Linking.openSettings()} />
        </Card>
      )}
      <Card style={{ alignItems: "center" }}>
        <Text variant="display">{fmt(recorderState.durationMillis)}</Text>
        <Text color="muted">{recorderState.isRecording ? "Recording…" : uri ? "Recorded" : "Ready"}</Text>
      </Card>
      {recorderState.isRecording ? (
        <Button title="Stop" variant="danger" onPress={stop} />
      ) : (
        <Button title={uri ? "Record again" : "Record"} onPress={start} disabled={denied} />
      )}
      {uri && !recorderState.isRecording && (
        <View style={{ gap: 8 }}>
          <Button title={playerStatus.playing ? "Pause" : "Play"} variant="secondary" onPress={togglePlay} />
          <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
            {fmt(playerStatus.currentTime * 1000)} / {fmt(playerStatus.duration * 1000)}
          </Text>
        </View>
      )}
    </Screen>
  );
}
