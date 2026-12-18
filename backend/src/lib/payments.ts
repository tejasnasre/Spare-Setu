/**
 * Env-gated online payments (Razorpay).
 *
 * Without RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET every online payment entry
 * point answers 503 PAYMENT_GATEWAY_DISABLED; offline payment status on orders
 * keeps working as before. When configured, the backend creates Razorpay
 * orders, serves a hosted checkout page (`/pay/:token`), and only marks an
 * order paid after verifying the Razorpay payment signature or a signed webhook.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { db } from "../db";
import { order, orderEvent, payment } from "../db/schema";
import { env } from "../config/env";
import { AppError, notFound } from "./errors";
import { log } from "./logger";

export type PaymentRow = typeof payment.$inferSelect;
export type OrderRow = typeof order.$inferSelect;
export type RazorpayConfig = {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  apiBaseUrl: string;
  timeoutMs: number;
};

export function razorpayConfig(): RazorpayConfig {
  return { ...env.payments.razorpay };
}

/** Online payment creation/verification is gated on both API keys. */
export function isPaymentsEnabled(cfg: RazorpayConfig = razorpayConfig()): boolean {
  return Boolean(cfg.keyId && cfg.keySecret);
}

/** Webhook processing additionally requires the dashboard webhook secret. */
export function isWebhookEnabled(cfg: RazorpayConfig = razorpayConfig()): boolean {
  return isPaymentsEnabled(cfg) && Boolean(cfg.webhookSecret);
}

/** 128-bit URL-safe token for the hosted checkout page (`/pay/:token`). */
export function newPayToken(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

/** Hosted checkout URL on the public API origin. */
export function payUrl(token: string): string {
  return `${env.authUrl.replace(/\/$/, "")}/pay/${token}`;
}

export function formatPaiseInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
}

function hmacSha256Hex(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Razorpay checkout signature: HMAC-SHA256("order_id|payment_id", key_secret). */
export function razorpayPaymentSignature(orderId: string, paymentId: string, secret: string): string {
  return hmacSha256Hex(secret, `${orderId}|${paymentId}`);
}

export function verifyRazorpayPaymentSignature(input: { orderId: string; paymentId: string; signature: string; secret: string }): boolean {
  if (!input.orderId || !input.paymentId || !input.signature || !input.secret) return false;
  return safeEqual(razorpayPaymentSignature(input.orderId, input.paymentId, input.secret), input.signature);
}

/** Webhook signature: HMAC-SHA256(raw request body, webhook_secret), sent as x-razorpay-signature. */
export function verifyRazorpayWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!rawBody || !signature || !secret) return false;
  return safeEqual(hmacSha256Hex(secret, rawBody), signature);
}

export type CreateOrderInput = {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
  fetchImpl?: typeof fetch;
};

/**
 * Create a Razorpay order (server-to-server). The amount is integer paise.
 * Never logs or returns the key secret.
 */
export async function createRazorpayOrder(cfg: RazorpayConfig, input: CreateOrderInput) {
  if (!isPaymentsEnabled(cfg)) {
    throw new AppError(503, "PAYMENT_GATEWAY_DISABLED", "Online payments are not enabled on this server");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  let res: Response;
  try {
    res = await (input.fetchImpl ?? fetch)(`${cfg.apiBaseUrl}/v1/orders`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt.slice(0, 40),
        notes: input.notes ?? {},
      }),
      signal: controller.signal,
    });
  } catch (err) {
    log.error("payments.provider_unreachable", { err: String(err) });
    throw new AppError(502, "PAYMENT_GATEWAY_ERROR", "Could not reach the payment gateway. Try again.");
  } finally {
    clearTimeout(timer);
  }

  let json: any = null;
  const text = await res.text().catch(() => "");
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const providerError = json?.error?.description ?? json?.error?.reason ?? json?.error?.code ?? "unknown";
    log.error("payments.provider_failed", { status: res.status, providerError: String(providerError).slice(0, 200) });
    throw new AppError(502, "PAYMENT_GATEWAY_ERROR", "Could not start the payment. Try again.");
  }
  if (!json || typeof json.id !== "string" || !json.id.startsWith("order_")) {
    log.error("payments.provider_bad_response", { status: res.status });
    throw new AppError(502, "PAYMENT_GATEWAY_ERROR", "The payment gateway returned an unexpected response.");
  }
  return {
    id: json.id as string,
    amount: Number(json.amount ?? input.amountPaise),
    currency: typeof json.currency === "string" ? json.currency : input.currency,
    status: typeof json.status === "string" ? json.status : "created",
  };
}

/** API-facing payment shape. The pay token is only exposed inside `checkoutUrl`. */
export function presentPayment(p: PaymentRow) {
  return {
    id: p.id,
    orderId: p.orderId,
    provider: p.provider,
    status: p.status,
    amountPaise: p.amountPaise,
    currency: p.currency,
    providerOrderId: p.providerOrderId,
    providerPaymentId: p.providerPaymentId,
    method: p.method,
    checkoutUrl: payUrl(p.payToken),
    verifiedAt: p.verifiedAt,
    paidAt: p.paidAt,
    createdAt: p.createdAt,
  };
}

export type MarkPaidResult = {
  payment: PaymentRow;
  order: OrderRow;
  alreadyProcessed: boolean;
  newlyPaid: boolean;
  refundRequired: boolean;
};

/**
 * Record a verified gateway capture and, if the order is still open and
 * unpaid, mark it paid in the same transaction. Repeated webhooks/callbacks
 * for the same payment row are idempotent. Captures on cancelled or already
 * paid orders are still recorded (financial trail) and flagged for refund.
 */
export async function markPaymentPaid(input: {
  paymentRowId: string;
  providerPaymentId: string | null;
  method?: string | null;
  verified: boolean;
}): Promise<MarkPaidResult> {
  return db.transaction(async (tx) => {
    const [p0] = await tx.select().from(payment).where(eq(payment.id, input.paymentRowId)).for("update");
    if (!p0) throw notFound("Payment");
    const [o0] = await tx.select().from(order).where(eq(order.id, p0.orderId)).for("update");
    if (!o0) throw notFound("Order");

    const alreadyProcessed = p0.status === "paid";
    const now = new Date();
    let p = p0;
    if (!alreadyProcessed) {
      const updated = await tx
        .update(payment)
        .set({
          status: "paid",
          providerPaymentId: input.providerPaymentId ?? p0.providerPaymentId,
          method: input.method ?? p0.method,
          failureReason: null,
          verifiedAt: input.verified ? now : p0.verifiedAt,
          paidAt: now,
          updatedAt: now,
        })
        .where(eq(payment.id, p0.id))
        .returning();
      p = updated[0] ?? p0;
    }

    let o = o0;
    let newlyPaid = false;
    let refundRequired = false;
    const ref = input.providerPaymentId ?? p.providerPaymentId ?? "unknown";
    if (!alreadyProcessed) {
      if (o0.status === "cancelled") {
        refundRequired = true;
        await tx.insert(orderEvent).values({
          orderId: o0.id,
          actorOrganizationId: o0.buyerOrganizationId,
          fromStatus: o0.status,
          toStatus: o0.status,
          note: `Online payment received after cancellation (${p.provider} ${ref}) — refund required`,
        });
      } else if (o0.paymentStatus === "paid") {
        refundRequired = true;
        await tx.insert(orderEvent).values({
          orderId: o0.id,
          actorOrganizationId: o0.buyerOrganizationId,
          fromStatus: o0.status,
          toStatus: o0.status,
          note: `Duplicate online payment received (${p.provider} ${ref}) — refund required`,
        });
      } else {
        const updated = await tx.update(order).set({ paymentStatus: "paid", updatedAt: now }).where(eq(order.id, o0.id)).returning();
        o = updated[0] ?? o0;
        newlyPaid = true;
        await tx.insert(orderEvent).values({
          orderId: o0.id,
          actorOrganizationId: o0.buyerOrganizationId,
          fromStatus: o0.status,
          toStatus: o0.status,
          note: `Paid online via ${p.provider} (${ref})`,
        });
      }
    }
    return { payment: p, order: o, alreadyProcessed, newlyPaid, refundRequired };
  });
}

/** Record a failed browser payment attempt without touching the order status. */
export async function markPaymentFailed(providerOrderId: string, reason: string | null): Promise<PaymentRow | null> {
  const [p] = await db.select().from(payment).where(eq(payment.providerOrderId, providerOrderId));
  if (!p) return null;
  if (p.status === "paid") return p;
  const updated = await db
    .update(payment)
    .set({
      status: "failed",
      failureReason: reason ? reason.slice(0, 300) : "Payment failed",
      updatedAt: new Date(),
    })
    .where(and(eq(payment.id, p.id), ne(payment.status, "paid")))
    .returning();
  return updated[0] ?? (await db.select().from(payment).where(eq(payment.id, p.id)).then((rows) => rows[0] ?? null));
}
