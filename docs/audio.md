# Audio — expo-audio

Installed with `expo install`. Config plugin in `app/app.json` sets `microphonePermission`. The same text is in `ios.infoPlist.NSMicrophoneUsageDescription`, which VisionCamera's video recording also uses. Background playback and recording are off.

- `app/src/lib/audio.ts`:
  - `requestMicrophonePermission()`.
  - `enableRecordingMode()` / `enablePlaybackMode()`. On iOS, the audio session must allow recording before `record()`, and should switch back afterwards so playback isn't routed to the earpiece.
- `app/src/app/audio.tsx` (route `/audio`, "Voice note" on home): record with `useAudioRecorder(RecordingPresets.HIGH_QUALITY)` and `useAudioRecorderState`, then play back the `recorder.uri` with `useAudioPlayer` and `useAudioPlayerStatus`.
- Playing a sound effect: `const p = useAudioPlayer(require("@/assets/sound.mp3")); p.play();`. Players don't rewind automatically, so call `seekTo(0)` before replaying.
