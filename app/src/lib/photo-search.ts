import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { api } from "./api";
import { translate } from "./i18n";
import type { ListingPage } from "./types";

/**
 * Largest edge sent for photo search. Matching needs the part's shape, not detail, and a
 * ~768 px JPEG is ~100–200 KB: quick to upload on a weak factory-floor connection.
 */
const MAX_EDGE = 768;

export type SearchPhoto = { uri: string; width: number; height: number };

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };

/** Camera or library → downscaled JPEG on disk. Null when the picker is dismissed. */
export async function pickSearchPhoto(source: "camera" | "library"): Promise<SearchPhoto | null> {
  const permission =
    source === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(source === "camera" ? translate("errors.cameraAccessOffSettings") : translate("errors.photoAccessOffSettings"));
  }
  const picked = await (source === "camera" ? ImagePicker.launchCameraAsync(PICKER_OPTIONS) : ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS));
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;

  // Re-encoding bakes in EXIF rotation and turns HEIC/WebP into JPEG (the server takes JPEG/PNG).
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_EDGE) {
    context.resize(asset.width >= asset.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** POST /v1/browse/search/image. Throws ApiError 503 PHOTO_SEARCH_UNAVAILABLE when the provider is down. */
export function searchByPhoto(photo: SearchPhoto, at?: { lat: number; lng: number } | null) {
  const body = new FormData();
  // Expo's fetch rejects React Native's `{ uri, name, type }` parts ("Unsupported FormDataPart
  // implementation"); an expo-file-system File is a Blob it can read.
  body.append("image", new File(photo.uri));
  return api<ListingPage>("/v1/browse/search/image", { body, query: { lat: at?.lat, lng: at?.lng } });
}
