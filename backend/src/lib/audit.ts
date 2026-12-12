import { db } from "../db";
import { auditLog } from "../db/schema";
import { log } from "./logger";

export type AuditEntry = {
  actorUserId?: string | null;
  organizationId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  meta?: Record<string, unknown>;
};

/** Write an audit record. Never fails the caller — audit loss is logged loudly instead. */
export async function audit(e: AuditEntry) {
  try {
    await db.insert(auditLog).values({
      actorUserId: e.actorUserId ?? null,
      organizationId: e.organizationId ?? null,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId ?? null,
      ipAddress: e.ip ?? null,
      userAgent: e.userAgent?.slice(0, 300) ?? null,
      meta: e.meta,
    });
  } catch (err) {
    log.error("audit.write_failed", { action: e.action, err: String(err) });
  }
}
