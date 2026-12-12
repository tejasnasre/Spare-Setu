import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio";

/** Microphone permission for recording. Returns true when granted. */
export async function requestMicrophonePermission(): Promise<boolean> {
  const current = await getRecordingPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await requestRecordingPermissionsAsync()).granted;
}

/** iOS needs recording enabled in the audio session before recording, and turned off after for normal playback. */
export const enableRecordingMode = () => setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
export const enablePlaybackMode = () => setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
