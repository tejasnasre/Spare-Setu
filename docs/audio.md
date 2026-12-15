# Audio — expo-audio

Installed with `expo install`. Config plugin in `app/app.json` sets `microphonePermission`. The same text is in `ios.infoPlist.NSMicrophoneUsageDescription`, which VisionCamera's video recording also uses. Background playback and recording are off.

- `app/src/lib/audio.ts`:
  - `requestMicrophonePermission()`.
  - `enableRecordingMode()` / `enablePlaybackMode()`. On iOS, the audio session must allow recording before `record()`, and should switch back afterwards so playback isn't routed to the earpiece.
- `app/src/app/audio.tsx` (route `/audio`, opened from the request form with `target=request-audio`): record with `useAudioRecorder(RecordingPresets.HIGH_QUALITY)` and `useAudioRecorderState`, then play back the `recorder.uri` with `useAudioPlayer` and `useAudioPlayerStatus`. The request form receives the result through the capture store (`src/stores/capture.ts`), uploads it as `request_audio` (private, ≤10 MB, one per request) via `src/lib/media.ts`, and `POST /v1/requests` receives the media id. Request detail plays the signed URL with `VoiceNotePlayer` (`src/components/media/attachments.tsx`).
- Playing a sound effect: `const p = useAudioPlayer(require("@/assets/sound.mp3")); p.play();`. Players don't rewind automatically, so call `seekTo(0)` before replaying.
