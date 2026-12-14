# Scanning — barcode / QR + OCR

Factories keep stock records on paper and in loose spreadsheets, so getting data *in* has to survive imperfect input (faded labels, mixed formats, no barcode at all). Two on-device paths cover it: scan a code when the part has one, photograph the paper when it doesn't. Nothing leaves the phone.

## Barcode / QR — VisionCamera Barcode Scanner

Installed: `react-native-vision-camera-barcode-scanner` 5.2.5 on top of the VisionCamera 5 we already ship. MLKit on device, development build required.

- `src/app/scan.tsx` (`/scan`) is a real in-app scanner, not a Google-hosted activity: our camera, our header, torch toggle, corner reticle, and copy. Close returns to where you came from.
- `useBarcodeScannerOutput({ barcodeFormats, onBarcodeScanned, onError })` runs as a `CameraOutput` attached to `<Camera />`, so it streams from the same session as future frame processors. `barcodeFormats: ["all-formats"]` because factory cartons mix QR, DataMatrix, Code 128/39 and ITF-14.
- First hit locks the screen (a frame callback can fire many times), fires a success haptic, and `router.replace("/search", { q })` — the scan screen leaves the stack, Back returns Home.
- `partCodeFromScan()` in `src/lib/barcode.ts` cleans raw payloads: drops the GS1 symbology prefix (`]C1`), keeps only the first `0x1D`-separated field (part number, not batch/date), strips control characters.
- Both Home's search row and the `/search` screen have a QR button; e-DUKAAN puts the scanner on the search surface too, and `q` arrives prefilled.
- No code on the label? The scan screen offers "Read the label from a photo" → `/ocr`, so a failed scan still gets the part in.

Why VisionCamera over [react-native-data-scanner](https://github.com/mrousavy/react-native-data-scanner): the one-shot wrapper opens **Google's own scanner activity** on Android — no overlay, no torch control, no branding, a visible app switch, and the formatters below never run. Per [VisionCamera vs Data Scanner](https://visioncamera.margelo.com/docs/visioncamera-vs-data-scanner), that is fine for a plain "scan a link" demo, but a production scanning flow wants VisionCamera's output + custom UI. We already pay for VisionCamera for `/camera`, so this adds no new camera stack.

## OCR — ExecuTorch PP-OCRv6

Installed: `react-native-executorch` 1.0.0 + peers, `expo-image-manipulator`. Model: `models.ocr.PADDLE.PPOCRV6_SMALL.DEFAULT` (≈25 MB, XNNPACK / Core ML / Vulkan).

- `src/app/ocr.tsx` (`/ocr`, opened from Home's camera icon): take/choose a photo → auto-run inference → list of lines with confidence. Tap a line to copy, tap the magnifier to search that line, "Copy all text" to move a page into a spreadsheet.
- `src/lib/ocr.ts` decodes the pick: re-encode through `expo-image-manipulator` (EXIF rotation baked in, longest edge 1600 px, JPEG 0.9), read pixels with Skia, hand `recognizeCharacters` an `ImageBuffer` (`rgba`, `hwc`). Downscaling first keeps a 12 MP photo from becoming a ~50 MB buffer on a cheap phone.
- Model downloads once on first open (progress shown) and is cached; inference and the charset live on the device.

## Use cases (e-DUKAAN, explored on a physical device)

1. **QR on part packing** — a custom full-screen scanner captioned "Scan the QR Code Printed on the TGP Part Packing", with a Photos fallback to decode an existing picture.
2. **Photo search** — camera button in the search bar, "Tap the search icon to see related products".
3. **Voice search** — mic beside search (not implemented in Spare-Setu yet).
4. **Part-number text** — the search field itself.

Spare-Setu mirrors 1 + 2 and adds the ingestion angle 4 misses: OCR a paper register/invoice/label and push the text into search or a clipboard/export.

## Not built yet

- Parsing OCR lines into stock rows (part number, qty, rate) and posting to `/v1/inventory` — the seller "photo your register" intake.
- Scanning during listing creation so a seller never types a part number.
- Live camera scanning (VisionCamera frame processors + `recognizeCharactersWorklet`) — only if one-shot proves too slow.
