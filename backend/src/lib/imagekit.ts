/**
 * ImageKit storage. The app uploads directly to ImageKit with short-lived signed
 * params from us (no file bytes pass through the API), then registers the file;
 * we confirm it exists, belongs in the caller's folder, and has an allowed type/size.
 */
import { createHmac } from "node:crypto";
import { env } from "../config/env";
import { AppError } from "./errors";

const API = "https://api.imagekit.io/v1";

export function isConfigured() {
  return Boolean(env.imagekit.privateKey && env.imagekit.publicKey && env.imagekit.urlEndpoint);
}

function hmac(data: string) {
  return createHmac("sha1", env.imagekit.privateKey).update(data).digest("hex");
}

export function uploadAuth(folder: string) {
  if (!isConfigured()) throw new AppError(503, "STORAGE_UNAVAILABLE", "File storage is not configured");
  const token = Bun.randomUUIDv7();
  const expire = Math.floor(Date.now() / 1000) + 10 * 60; // must be < 1h per ImageKit
  return { token, expire, signature: hmac(token + expire), publicKey: env.imagekit.publicKey, urlEndpoint: env.imagekit.urlEndpoint, folder };
}

export type IkFile = {
  fileId: string;
  name: string;
  filePath: string;
  url: string;
  thumbnail?: string;
  fileType: string;
  mime?: string;
  size: number;
  width?: number;
  height?: number;
  isPrivateFile?: boolean;
};

export async function getFileDetails(fileId: string): Promise<IkFile | null> {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(fileId)) return null;
  const res = await fetch(`${API}/files/${fileId}/details`, {
    headers: { authorization: "Basic " + btoa(`${env.imagekit.privateKey}:`) },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new AppError(502, "STORAGE_ERROR", "Could not verify the uploaded file");
  return (await res.json()) as IkFile;
}

export async function deleteFile(fileId: string) {
  await fetch(`${API}/files/${fileId}`, {
    method: "DELETE",
    headers: { authorization: "Basic " + btoa(`${env.imagekit.privateKey}:`) },
    signal: AbortSignal.timeout(8000),
  }).catch(() => undefined);
}

/** Time-limited URL for private files (KYB documents, invoices). */
export function signedUrl(url: string, ttlSec = 600) {
  const expiry = Math.floor(Date.now() / 1000) + ttlSec;
  const base = env.imagekit.urlEndpoint.replace(/\/$/, "") + "/";
  const path = url.startsWith(base) ? url.slice(base.length) : url;
  const sig = hmac(path + expiry);
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}ik-t=${expiry}&ik-s=${sig}`;
}

/** Signed link to a private photo without its metadata (GPS, phone model). The signature covers `tr`, so it can't be changed to one that keeps it. */
export const signedPhotoUrl = (url: string, ttlSec = 600) => signedUrl(`${url}${url.includes("?") ? "&" : "?"}tr=md-false`, ttlSec);
