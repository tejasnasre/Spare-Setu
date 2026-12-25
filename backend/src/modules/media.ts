/**
 * Direct-to-ImageKit uploads.
 *  1. POST /v1/media/upload-auth { purpose }  -> signed params + the folder the client must upload into
 *  2. client uploads to ImageKit
 *  3. POST /v1/media { fileId, purpose }      -> server verifies with ImageKit and records the asset
 *
 * File URLs reach the other side of a deal before it is agreed, so they must not say whose file it is.
 */
import { Elysia, t } from "elysia";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { mediaAsset, member } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { deleteFile, getFileDetails, signedPhotoUrl, signedUrl, uploadAuth } from "../lib/imagekit";
import { newUploadFolder, ownsUploadFolder } from "../lib/upload-folder";
import { forbidden, notFound, unprocessable } from "../lib/errors";
import { platformRoleAllows } from "../lib/permissions";
import { Id, oneOf } from "./_shared";

const PurposeT = oneOf([
  "part_image",
  "request_image",
  "request_audio",
  "verification_doc",
  "business_logo",
  "avatar",
  "invoice",
  "import_file",
  "message_attachment",
  "dispute_evidence",
]);
type Purpose = typeof PurposeT.static;

const IMG = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const AUDIO = ["audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac", "audio/mpeg", "audio/3gpp", "audio/webm", "audio/wav", "audio/x-wav"];
const RULES: Record<Purpose, { mimes: string[]; maxBytes: number; private: boolean }> = {
  part_image: { mimes: IMG, maxBytes: 8e6, private: false },
  // Private: on a public URL anyone can ask ImageKit for the photo's metadata (tr=md-true), GPS included.
  request_image: { mimes: IMG, maxBytes: 8e6, private: true },
  request_audio: { mimes: AUDIO, maxBytes: 10e6, private: true },
  business_logo: { mimes: IMG, maxBytes: 2e6, private: false },
  avatar: { mimes: IMG, maxBytes: 2e6, private: false },
  verification_doc: { mimes: [...IMG, "application/pdf"], maxBytes: 10e6, private: true },
  invoice: { mimes: [...IMG, "application/pdf"], maxBytes: 10e6, private: true },
  dispute_evidence: { mimes: [...IMG, "application/pdf", "video/mp4"], maxBytes: 25e6, private: true },
  message_attachment: { mimes: [...IMG, ...AUDIO, "application/pdf"], maxBytes: 10e6, private: true },
  import_file: { mimes: ["text/csv", "text/plain", "application/vnd.ms-excel"], maxBytes: 5e6, private: true },
};

export const mediaModule = new Elysia({ prefix: "/v1/media", tags: ["Media"] })
  .use(http)
  .use(context)
  .post(
    "/upload-auth",
    ({ body, biz }) => {
      const rule = RULES[body.purpose];
      return { ...uploadAuth(newUploadFolder(body.purpose, biz.id)), maxBytes: rule.maxBytes, allowedMimeTypes: rule.mimes, isPrivateFile: rule.private };
    },
    { business: { allowMissingProfile: true }, rateLimit: { max: 60, windowSec: 600, scope: "media.auth" }, body: t.Object({ purpose: PurposeT }) },
  )
  .post(
    "/",
    async ({ body, biz, user, set }) => {
      const file = await getFileDetails(body.fileId);
      if (!file) throw notFound("Uploaded file");
      const rule = RULES[body.purpose];
      const reject = async (msg: string) => {
        await deleteFile(body.fileId);
        throw unprocessable(msg);
      };
      if (!ownsUploadFolder(file.filePath, body.purpose, biz.id)) return reject("File was uploaded to the wrong folder");
      const mime = file.mime ?? "";
      if (!rule.mimes.includes(mime)) return reject(`File type ${mime || "unknown"} is not allowed here`);
      if (file.size > rule.maxBytes) return reject("File is too large");
      if (rule.private && !file.isPrivateFile) return reject("This file must be uploaded as private");

      const [row] = await db
        .insert(mediaAsset)
        .values({
          ownerUserId: user.id,
          organizationId: biz.id,
          providerFileId: file.fileId,
          filePath: file.filePath,
          url: file.url,
          mimeType: mime,
          sizeBytes: file.size,
          width: file.width,
          height: file.height,
          purpose: body.purpose,
          isPrivate: rule.private,
        })
        .onConflictDoNothing({ target: mediaAsset.providerFileId })
        .returning();
      if (!row) {
        const [existing] = await db.select().from(mediaAsset).where(eq(mediaAsset.providerFileId, file.fileId));
        if (existing?.organizationId !== biz.id) throw forbidden();
        return existing;
      }
      set.status = 201;
      return { ...row, url: row.isPrivate ? signedUrl(row.url) : row.url };
    },
    { business: { allowMissingProfile: true }, rateLimit: { max: 60, windowSec: 600, scope: "media.register" }, body: t.Object({ fileId: t.String({ maxLength: 64 }), purpose: PurposeT }) },
  )
  /** Get a viewable URL. Private files: owning business, order counterparties (invoices), or staff. */
  .get(
    "/:id/url",
    async ({ params, user }) => {
      const [m] = await db.select().from(mediaAsset).where(eq(mediaAsset.id, params.id));
      if (!m) throw notFound("File");
      if (!m.isPrivate) return { url: m.url };
      const isStaff = platformRoleAllows((user as { role?: string }).role, { verification: ["read"] });
      let allowed = isStaff;
      if (!allowed && m.organizationId) {
        const [mem] = await db.select({ id: member.id }).from(member).where(and(eq(member.organizationId, m.organizationId), eq(member.userId, user.id)));
        allowed = !!mem;
      }
      if (!allowed && (m.purpose === "invoice" || m.purpose === "message_attachment" || m.purpose === "dispute_evidence")) {
        allowed = await counterpartyCanView(m.id, user.id);
      }
      if (!allowed) throw forbidden();
      const chatPhoto = m.purpose === "message_attachment" && m.mimeType?.startsWith("image/");
      return { url: chatPhoto ? signedPhotoUrl(m.url) : signedUrl(m.url, 600), expiresInSec: 600 };
    },
    { auth: true, params: t.Object({ id: Id }) },
  );

/** Invoices/attachments are visible to members of the other party on the related order/thread. */
async function counterpartyCanView(mediaId: string, userId: string) {
  const r = await db.execute(sql`
    select 1 from "order" o
      join member m on m.user_id = ${userId} and m.organization_id in (o.buyer_organization_id, o.seller_organization_id)
      where o.invoice_media_id = ${mediaId}
    union all
    select 1 from message msg
      join thread th on th.id = msg.thread_id
      join member m on m.user_id = ${userId} and m.organization_id in (th.buyer_organization_id, th.seller_organization_id)
      where msg.media_id = ${mediaId}
    union all
    select 1 from dispute d
      join "order" o on o.id = d.order_id
      join member m on m.user_id = ${userId} and m.organization_id in (o.buyer_organization_id, o.seller_organization_id)
      where ${mediaId} = any(d.evidence_media_ids)
    limit 1`);
  return r.length > 0;
}
