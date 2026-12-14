import { Skia } from "@shopify/react-native-skia";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import RNBlobUtil from "react-native-blob-util";
import type { ImageBuffer } from "react-native-executorch/cv";

/**
 * Largest edge fed to the OCR pipeline. A 12–48 MP phone photo turns into a
 * 50–200 MB RGBA buffer, so downscale first — PP-OCRv6 still reads text cleanly
 * at this size, and low/mid-range Android devices stay within memory.
 */
const MAX_EDGE = 1600;

export type OcrImage = {
  /** Local file holding the exact pixels handed to the model (also used for the preview). */
  uri: string;
  /** Raw RGBA / HWC buffer consumed by `recognizeCharacters`. */
  buffer: ImageBuffer;
  width: number;
  height: number;
};

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };

/**
 * Opens the camera or photo library and decodes the result into an ExecuTorch
 * image buffer. Throws a user-readable error when permission is missing or the
 * file cannot be decoded; returns `null` when the picker is dismissed.
 */
export async function pickOcrImage(source: "camera" | "library"): Promise<OcrImage | null> {
  const permission =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      source === "camera"
        ? "Camera access is off. Allow it in Settings to photograph a label."
        : "Photo access is off. Allow it in Settings to pick a photo.",
    );
  }

  const picked = await (source === "camera"
    ? ImagePicker.launchCameraAsync(PICKER_OPTIONS)
    : ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS));
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;

  // Re-encoding bakes EXIF rotation in and yields a format Skia decodes on both platforms.
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_EDGE) {
    context.resize(asset.width >= asset.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });

  return decodeImage(saved.uri);
}

async function decodeImage(uri: string): Promise<OcrImage> {
  const path = uri.startsWith("file://") ? decodeURIComponent(uri.slice("file://".length)) : uri;
  const base64 = await RNBlobUtil.fs.readFile(path, "base64");
  const data = Skia.Data.fromBase64(base64);
  const image = Skia.Image.MakeImageFromEncoded(data);
  data.dispose();
  if (!image) throw new Error("Could not decode that photo. Try another one.");

  try {
    const pixels = image.readPixels();
    if (!(pixels instanceof Uint8Array)) throw new Error("Could not read that photo's pixels.");
    const width = image.width();
    const height = image.height();
    return {
      uri,
      width,
      height,
      buffer: { data: pixels, width, height, format: "rgba", layout: "hwc" },
    };
  } finally {
    image.dispose();
  }
}
