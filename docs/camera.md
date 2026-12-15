# Camera — VisionCamera v5

Packages (installed with `bun add`): `react-native-vision-camera` 5.x, `react-native-vision-camera-barcode-scanner`, `react-native-nitro-modules`, `react-native-nitro-image`. v5 is built on Nitro Modules. It needs a development build (prebuild), not Expo Go.

- No config plugin. Permissions are set directly in `app/app.json`: iOS `NSCameraUsageDescription` / `NSMicrophoneUsageDescription` in `ios.infoPlist`, Android `CAMERA` / `RECORD_AUDIO` in `android.permissions`.
- Screen: `app/src/app/camera.tsx` (route `/camera`, opened with a `target` param from forms):
  - Entry points: request form photo attach (`target=request-photo`), stock item add/edit form (`target=inventory-photo`). The caller starts a capture in `app/src/stores/capture.ts`, pushes `/camera?target=...`, receives the result through `useCaptureResult(target, cb)`, then uploads it via `app/src/lib/media.ts` (`request_image` or `part_image`).
  - `useCameraPermission()` asks on open. If the user denied permanently, it falls back to `Linking.openSettings()`.
  - Renders `<Camera device outputs={[photoOutput]} isActive />`, with `isActive` true only while the screen is focused and the app is in the foreground.
  - Captures with `photoOutput.capturePhotoToFile({}, {})`. This returns `filePath`, a plain path, so prefix it with `file://` for `<Image>`.
- v5 API notes: outputs are hooks (`usePhotoOutput`, `useVideoOutput`, `useFrameOutput`, …) passed to `outputs`. `device` accepts a `CameraDevice` or `'back'` / `'front'`. Remove `RECORD_AUDIO` / the microphone text if video with audio is never needed.
