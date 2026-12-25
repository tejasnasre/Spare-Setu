/**
 * Upload folders that don't say who uploaded. A folder named after the business would identify it in every
 * file URL and link all its photos together, so each upload gets a random one. The keyed tag lets us check,
 * without storing anything, that a folder was issued to this business for this purpose.
 */
import { createHmac } from "node:crypto";
import { env } from "../config/env";

const tag = (nonce: string, purpose: string, orgId: string) =>
  createHmac("sha256", env.authSecret).update(`upload-folder:${nonce}:${purpose}:${orgId}`).digest("hex").slice(0, 32);

export function newUploadFolder(purpose: string, orgId: string) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(8))).toString("hex");
  return `/u/${nonce}${tag(nonce, purpose, orgId)}`;
}

export function ownsUploadFolder(filePath: string, purpose: string, orgId: string) {
  const m = /^\/u\/([0-9a-f]{16})([0-9a-f]{32})\/[^/]+$/.exec(filePath);
  return !!m && m[2] === tag(m[1]!, purpose, orgId);
}
