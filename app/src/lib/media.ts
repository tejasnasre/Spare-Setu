import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api } from "./api";
import type { MediaAsset } from "./types";
import { translate } from "./i18n";

/** Direct-to-ImageKit upload: signed params from our API, file bytes straight to ImageKit, then register. */
const IMAGEKIT_UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload";

export type MediaPurpose = "part_image" | "request_image" | "request_audio" | "business_logo" | "avatar" | "verification_doc" | "dispute_evidence";

export type PickedFile = {
  uri: string;
  name: string;
  mimeType: string;
};

type UploadAuth = {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
  folder: string;
  maxBytes: number;
  allowedMimeTypes: string[];
  isPrivateFile: boolean;
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/aac",
  mp3: "audio/mpeg",
  "3gp": "audio/3gpp",
  webm: "audio/webm",
  wav: "audio/wav",
};

export function guessMimeType(nameOrUri: string): string {
  const clean = nameOrUri.split(/[?#]/)[0] ?? "";
  const ext = clean.includes(".") ? clean.split(".").pop()?.toLowerCase() : undefined;
  return (ext && MIME_BY_EXT[ext]) || "application/octet-stream";
}

function fileNameFor(uri: string, fallback: string) {
  const clean = uri.split(/[?#]/)[0] ?? "";
  const last = clean.split("/").pop();
  return last && last.includes(".") ? last : fallback;
}

/** Pick one image from the phone gallery. Returns null if the user cancels. */
export async function pickImageFromLibrary(): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(translate("errors.photoAccessOffSettings"));
  }
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9, allowsMultipleSelection: false });
  if (picked.canceled) return null;
  const asset = picked.assets[0];
  if (!asset) return null;
  const name = asset.fileName ?? fileNameFor(asset.uri, `photo-${Date.now()}.jpg`);
  return {
    uri: asset.uri,
    name,
    mimeType: asset.mimeType ?? guessMimeType(name),
  };
}

/** Pick one image or PDF from the phone's files. Returns null if the user cancels. */
export async function pickDocumentFromFiles(): Promise<PickedFile | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ["image/*", "application/pdf"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled) return null;
  const asset = picked.assets[0];
  if (!asset) return null;
  return {
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? guessMimeType(asset.name),
  };
}

function uniqueName(original: string) {
  const safe = original.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80) || "file";
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`;
}

/**
 * Photos other businesses can see are re-encoded first: that drops the GPS position and phone details
 * a camera writes into the file. The new name matters too, since it ends up in the photo's link.
 */
const SHOWN_TO_OTHERS: MediaPurpose[] = ["request_image", "part_image"];

async function withoutMetadata(file: PickedFile): Promise<PickedFile> {
  const rendered = await ImageManipulator.manipulate(file.uri).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  return { uri: saved.uri, name: "photo.jpg", mimeType: "image/jpeg" };
}

/**
 * Upload one file and register it with our API. Returns the stored media asset
 * whose id can be passed in a request / inventory `mediaIds`.
 */
export async function uploadMedia(picked: PickedFile, purpose: MediaPurpose): Promise<MediaAsset> {
  const file = SHOWN_TO_OTHERS.includes(purpose) ? await withoutMetadata(picked) : picked;
  const auth = await api<UploadAuth>("/v1/media/upload-auth", { body: { purpose } });
  if (auth.allowedMimeTypes.length && !auth.allowedMimeTypes.includes(file.mimeType)) {
    throw new Error(translate("errors.unsupportedFileType", { type: file.mimeType }));
  }

  const fileName = uniqueName(file.name);
  const form = new FormData();
  // React Native FormData accepts a file descriptor object here.
  form.append("file", { uri: file.uri, name: fileName, type: file.mimeType } as unknown as Blob);
  form.append("fileName", fileName);
  form.append("publicKey", auth.publicKey);
  form.append("token", auth.token);
  form.append("signature", auth.signature);
  form.append("expire", String(auth.expire));
  form.append("folder", auth.folder);
  form.append("useUniqueFileName", "true");
  form.append("isPrivateFile", auth.isPrivateFile ? "true" : "false");

  let res: Response;
  try {
    res = await fetch(IMAGEKIT_UPLOAD_URL, { method: "POST", body: form, headers: { Accept: "application/json" } });
  } catch {
    throw new Error(translate("errors.uploadFailedCheckConnection"));
  }
  const data = (await res.json().catch(() => null)) as { fileId?: string; message?: string } | null;
  if (!res.ok || !data?.fileId) throw new Error(data?.message ?? translate("errors.uploadFailed"));

  return api<MediaAsset>("/v1/media", { body: { fileId: data.fileId, purpose } });
}
