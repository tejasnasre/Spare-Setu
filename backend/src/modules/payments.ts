/**
 * Online payments (env-gated Razorpay gateway).
 *
 * - Buyer starts an online payment for an order -> Razorpay order created,
 *   hosted checkout page served at `/pay/:token`.
 * - Razorpay returns the signed payment to the checkout page, which calls
 *   `POST /v1/payments/razorpay/verify` (signature-checked) or the dashboard
 *   sends a webhook to `POST /v1/payments/webhook/razorpay` (HMAC-checked).
 * - Both paths mark the payment and order paid transactionally; duplicate
 *   callbacks are idempotent.
 */
import { Elysia, t } from "elysia";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../db";
import { order, payment } from "../db/schema";
import { context } from "../plugins/context";
import { http } from "../plugins/http";
import { sideOf } from "../lib/orders";
import { sellerIsHidden } from "../lib/privacy";
import { notifyOrg } from "../lib/notify";
import { audit } from "../lib/audit";
import { AppError, conflict, forbidden, notFound, unprocessable } from "../lib/errors";
import { escapeHtml } from "../lib/email";
import { log } from "../lib/logger";
import {
  createRazorpayOrder,
  formatPaiseInr,
  isPaymentsEnabled,
  isWebhookEnabled,
  markPaymentFailed,
  markPaymentPaid,
  newPayToken,
  presentPayment,
  razorpayConfig,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  type MarkPaidResult,
  type OrderRow,
  type PaymentRow,
  type RazorpayConfig,
} from "../lib/payments";
import { Id } from "./_shared";

const TokenT = t.String({ minLength: 16, maxLength: 80, pattern: "^[A-Za-z0-9_-]+$" });

async function afterPaymentPaid(result: MarkPaidResult, opts: { source: "verify" | "webhook"; ip?: string }) {
  const { payment: p, order: o, newlyPaid, alreadyProcessed, refundRequired } = result;
  if (newlyPaid || refundRequired) {
    void notifyOrg(o.sellerOrganizationId, { order: ["read"] }, {
      type: "order.payment",
      title: refundRequired ? `${o.code}: Online payment needs review` : `${o.code}: Payment received online`,
      body: refundRequired
        ? `An online payment of ${formatPaiseInr(p.amountPaise)} arrived after the order closed or was already paid. A refund may be needed.`
        : `${formatPaiseInr(p.amountPaise)} received for ${o.partSnapshot.description}.`,
      data: { orderId: o.id, paymentId: p.id, paymentStatus: p.status, orderPaymentStatus: o.paymentStatus },
    });
  }
  if (!alreadyProcessed) {
    await audit({
      organizationId: o.buyerOrganizationId,
      action: refundRequired ? "payment.refund_required" : "payment.paid",
      entityType: "order",
      entityId: o.id,
      ip: opts.ip,
      meta: {
        paymentId: p.id,
        provider: p.provider,
        providerPaymentId: p.providerPaymentId,
        amountPaise: p.amountPaise,
        source: opts.source,
        refundRequired,
      },
    });
  }
}

function payNotFoundPage(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payment link not found · Spare Setu</title><style>body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:48px 20px;text-align:center;background:#fafaf9;color:#262626}h1{font-size:20px}</style></head><body><h1>Payment link not found</h1><p>This payment link is invalid. Go back to the Spare Setu app and try again.</p></body></html>`;
}

const PAGE_STYLE = `
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; padding: 20px; background: #fafaf9; color: #262626; }
  main { max-width: 480px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .card { background: #fff; border: 1px solid #e7e5e4; border-radius: 14px; padding: 18px; }
  h1 { font-size: 20px; margin: 0 0 6px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #78716c; margin: 0 0 8px; }
  p { margin: 5px 0; line-height: 1.45; }
  .muted { color: #78716c; font-size: 13px; }
  .amount { font-size: 28px; font-weight: 700; margin: 8px 0; }
  .status { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #dcfce7; color: #14532d; font-weight: 600; font-size: 13px; }
  .status.warn { background: #fef3c7; color: #7c2d12; }
  button { border: 0; border-radius: 10px; padding: 14px; font-size: 16px; font-weight: 700; background: #f59e0a; color: #000; width: 100%; margin-top: 10px; cursor: pointer; }
  button:disabled { opacity: .6; }
  .error { color: #b91c1c; background: #fef2f2; border-radius: 10px; padding: 10px 12px; font-size: 14px; margin-top: 10px; }
  .ok-icon { font-size: 34px; margin-bottom: 6px; }
`;

function payPage(p: PaymentRow, o: OrderRow, cfg: RazorpayConfig): string {
  const buyerName = o.buyerSnapshot.tradeName ?? o.buyerSnapshot.legalName;
  const sellerName = o.sellerSnapshot.tradeName ?? o.sellerSnapshot.legalName;
  const amount = formatPaiseInr(p.amountPaise);
  const paid = p.status === "paid";
  const cancelled = o.status === "cancelled";
  const enabled = isPaymentsEnabled(cfg);

  let body: string;
  if (paid) {
    body = `
  <div class="card">
    <div class="ok-icon">✅</div>
    <h1>Payment received</h1>
    <p><span class="status">Paid</span></p>
    <p class="amount">${escapeHtml(amount)}</p>
    <p class="muted">Paid ${escapeHtml(new Date(p.paidAt ?? p.updatedAt).toLocaleString("en-IN"))}${p.providerPaymentId ? ` · ${escapeHtml(p.providerPaymentId)}` : ""}</p>
    <p>You can close this page and return to the Spare Setu app.</p>
  </div>`;
  } else if (cancelled) {
    body = `
  <div class="card">
    <h1>Order cancelled</h1>
    <p><span class="status warn">Cancelled</span></p>
    <p>This order was cancelled, so online payment is not available.</p>
  </div>`;
  } else if (!enabled) {
    body = `
  <div class="card">
    <h1>Online payment unavailable</h1>
    <p>Online payments are not enabled on this server right now. Return to the app and use offline payment terms.</p>
  </div>`;
  } else {
    const clientCfg = {
      keyId: cfg.keyId,
      providerOrderId: p.providerOrderId,
      amountPaise: p.amountPaise,
      currency: p.currency,
      orderCode: o.code,
      buyerName,
      buyerPhone: o.buyerSnapshot.phone ?? "",
    };
    const cfgLiteral = JSON.stringify(clientCfg).replace(/</g, "\\u003c");
    const failedNote =
      p.status === "failed"
        ? `<p class="error">The previous attempt failed${p.failureReason ? ` (${escapeHtml(p.failureReason)})` : ""}. You can try again.</p>`
        : "";
    body = `
  <div class="card">
    <h2>Order</h2>
    <h1>${escapeHtml(o.code)}</h1>
    <p>${escapeHtml(String(o.quantity))} × ${escapeHtml(o.partSnapshot.description)}</p>
    <p class="muted">${escapeHtml(sellerName)} → ${escapeHtml(buyerName)}</p>
    <p class="amount">${escapeHtml(amount)}</p>
    <p class="muted">Secure payment via Razorpay (UPI, cards, net banking).</p>
    ${failedNote}
    <button id="pay-btn" type="button">Pay ${escapeHtml(amount)}</button>
    <div id="pay-error" class="error" style="display:none"></div>
    <p id="pay-status" class="muted" style="display:none"></p>
  </div>
  <p class="muted" style="text-align:center">Payment status is confirmed by Spare Setu before the order is marked paid.</p>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <script>
  (function () {
    var cfg = ${cfgLiteral};
    var btn = document.getElementById("pay-btn");
    var errBox = document.getElementById("pay-error");
    var statusBox = document.getElementById("pay-status");
    function showError(message) {
      errBox.textContent = message;
      errBox.style.display = message ? "block" : "none";
    }
    function setBusy(busy, text) {
      btn.disabled = busy;
      statusBox.textContent = text || "";
      statusBox.style.display = text ? "block" : "none";
    }
    btn.addEventListener("click", function () {
      showError("");
      if (!window.Razorpay) {
        showError("Could not load the payment checkout. Check your connection and try again.");
        return;
      }
      var rzp = new window.Razorpay({
        key: cfg.keyId,
        amount: cfg.amountPaise,
        currency: cfg.currency,
        name: "Spare Setu",
        description: "Order " + cfg.orderCode,
        order_id: cfg.providerOrderId,
        prefill: { name: cfg.buyerName, contact: cfg.buyerPhone },
        notes: { order_code: cfg.orderCode },
        theme: { color: "#FF7A45" },
        handler: function (response) {
          setBusy(true, "Verifying payment…");
          fetch("/v1/payments/razorpay/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            })
          }).then(function (r) {
            return r.json().then(function (j) { return { ok: r.ok, json: j }; });
          }).then(function (res) {
            if (res.ok) {
              window.location.reload();
            } else {
              setBusy(false, "");
              showError((res.json && res.json.error && res.json.error.message) || "Payment verification failed.");
            }
          }).catch(function () {
            setBusy(false, "");
            showError("Could not verify the payment. If money was deducted, refresh this page in a moment.");
          });
        },
        modal: {
          ondismiss: function () {
            setBusy(false, "");
          }
        }
      });
      rzp.on("payment.failed", function (resp) {
        setBusy(false, "");
        showError((resp && resp.error && resp.error.description) || "Payment failed. Please try again.");
      });
      rzp.open();
    });
  })();
  </script>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pay ${escapeHtml(o.code)} · Spare Setu</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
  <div class="card">
    <h2>Spare Setu secure payment</h2>
    <p class="muted">${escapeHtml(sellerName)} → ${escapeHtml(buyerName)}</p>
  </div>
  ${body}
</main>
</body>
</html>`;
}

export const paymentsModule = new Elysia({ tags: ["Payments"] })
  .use(http)
  .use(context)
  /** Buyer starts (or resumes) an online payment attempt for an order. */
  .post(
    "/v1/orders/:id/payments",
    async ({ params, biz, user, ip, set }) => {
      const [o] = await db.select().from(order).where(eq(order.id, params.id));
      if (!o) throw notFound("Order");
      if (sideOf(o, biz.id) !== "buyer") throw forbidden("Only the buyer can pay for an order");
      if (o.status === "cancelled") throw conflict("Order is cancelled");
      // The checkout page names the seller, and a seller that may still decline shouldn't be paid.
      if (sellerIsHidden(o)) throw conflict("You can pay once the seller confirms the order");
      if (o.paymentStatus === "paid") throw conflict("Order is already paid");
      if (o.currency !== "INR") throw unprocessable("Online payments support INR orders only");
      if (o.totalPaise < 100) throw unprocessable("Order amount is too small for online payment");

      const cfg = razorpayConfig();
      if (!isPaymentsEnabled(cfg)) {
        throw new AppError(503, "PAYMENT_GATEWAY_DISABLED", "Online payments are not enabled on this server");
      }

      // Reuse an open attempt so repeated taps open the same Razorpay order.
      const [existing] = await db
        .select()
        .from(payment)
        .where(and(eq(payment.orderId, o.id), eq(payment.status, "created")))
        .orderBy(desc(payment.createdAt))
        .limit(1);
      if (existing) {
        set.status = 200;
        return presentPayment(existing);
      }

      const providerOrder = await createRazorpayOrder(cfg, {
        amountPaise: o.totalPaise,
        currency: o.currency,
        receipt: o.code,
        notes: { orderId: o.id, orderCode: o.code },
      });
      const inserted = await db
        .insert(payment)
        .values({
          orderId: o.id,
          provider: "razorpay",
          providerOrderId: providerOrder.id,
          amountPaise: o.totalPaise,
          currency: o.currency,
          payToken: newPayToken(),
        })
        .returning();
      const p = inserted[0]!;
      await audit({
        actorUserId: user.id,
        organizationId: biz.id,
        action: "payment.created",
        entityType: "order",
        entityId: o.id,
        ip,
        meta: { paymentId: p.id, providerOrderId: p.providerOrderId, amountPaise: p.amountPaise },
      });
      set.status = 201;
      return presentPayment(p);
    },
    {
      business: { can: { purchase: ["pay_order"] } },
      rateLimit: { max: 20, windowSec: 600, scope: "order.payment.create" },
      params: t.Object({ id: Id }),
      detail: { summary: "Start an online payment attempt for an order (buyer only)" },
    },
  )
  /** Razorpay checkout callback: verify the HMAC signature before marking anything paid. */
  .post(
    "/v1/payments/razorpay/verify",
    async ({ body, ip }) => {
      const cfg = razorpayConfig();
      if (!isPaymentsEnabled(cfg)) {
        throw new AppError(503, "PAYMENT_GATEWAY_DISABLED", "Online payments are not enabled on this server");
      }
      const [p] = await db.select().from(payment).where(eq(payment.providerOrderId, body.razorpay_order_id));
      if (!p) throw notFound("Payment");
      const valid = verifyRazorpayPaymentSignature({
        orderId: body.razorpay_order_id,
        paymentId: body.razorpay_payment_id,
        signature: body.razorpay_signature,
        secret: cfg.keySecret,
      });
      if (!valid) {
        throw new AppError(422, "INVALID_PAYMENT_SIGNATURE", "Payment signature could not be verified");
      }
      const result = await markPaymentPaid({
        paymentRowId: p.id,
        providerPaymentId: body.razorpay_payment_id,
        verified: true,
      });
      await afterPaymentPaid(result, { source: "verify", ip });
      return {
        ok: true,
        orderId: result.order.id,
        paymentId: result.payment.id,
        paymentStatus: result.payment.status,
        orderPaymentStatus: result.order.paymentStatus,
        alreadyProcessed: result.alreadyProcessed,
        refundRequired: result.refundRequired,
      };
    },
    {
      rateLimit: { max: 60, windowSec: 60, scope: "payment.verify" },
      body: t.Object({
        razorpay_order_id: t.String({ pattern: "^order_[A-Za-z0-9]+$", maxLength: 100 }),
        razorpay_payment_id: t.String({ pattern: "^pay_[A-Za-z0-9]+$", maxLength: 100 }),
        razorpay_signature: t.String({ pattern: "^[a-f0-9]{64}$", maxLength: 64 }),
      }),
      detail: { summary: "Verify a Razorpay checkout callback and mark the order paid" },
    },
  )
  /** Razorpay webhook: HMAC over the raw body using RAZORPAY_WEBHOOK_SECRET. */
  .post(
    "/v1/payments/webhook/razorpay",
    async ({ body, headers, ip }) => {
      const cfg = razorpayConfig();
      if (!isWebhookEnabled(cfg)) {
        throw new AppError(503, "PAYMENT_WEBHOOK_DISABLED", "Payment webhooks are not enabled on this server");
      }
      const raw = typeof body === "string" ? body : "";
      const signature = headers["x-razorpay-signature"] ?? "";
      if (!verifyRazorpayWebhookSignature(raw, signature, cfg.webhookSecret)) {
        throw unprocessable("Invalid webhook signature");
      }
      let evt: any;
      try {
        evt = JSON.parse(raw);
      } catch {
        throw new AppError(400, "BAD_REQUEST", "Malformed webhook payload");
      }
      const eventName = typeof evt?.event === "string" ? evt.event : "";

      if (eventName === "payment.captured" || eventName === "order.paid") {
        const isOrderPaid = eventName === "order.paid";
        const entity = isOrderPaid ? evt?.payload?.order?.entity : evt?.payload?.payment?.entity;
        const providerOrderId = isOrderPaid ? entity?.id : entity?.order_id;
        if (typeof providerOrderId !== "string" || !providerOrderId) {
          throw unprocessable("Webhook payload is missing the order id");
        }
        const paymentEntity = evt?.payload?.payment?.entity;
        const providerPaymentId =
          typeof paymentEntity?.id === "string" ? paymentEntity.id : !isOrderPaid && typeof entity?.id === "string" ? entity.id : null;
        const [p] = await db.select().from(payment).where(eq(payment.providerOrderId, providerOrderId));
        if (!p) {
          log.warn("payments.webhook_unknown_order", { event: eventName, providerOrderId });
          return { ok: true, ignored: true, reason: "unknown_order" };
        }
        const paidAmount = Number(isOrderPaid ? (entity?.amount_paid ?? entity?.amount) : entity?.amount);
        if (Number.isFinite(paidAmount) && paidAmount !== p.amountPaise) {
          log.error("payments.webhook_amount_mismatch", { providerOrderId, expected: p.amountPaise, received: paidAmount });
          throw unprocessable("Webhook amount does not match the payment");
        }
        const method =
          typeof paymentEntity?.method === "string" ? paymentEntity.method : typeof entity?.method === "string" ? entity.method : null;
        const result = await markPaymentPaid({
          paymentRowId: p.id,
          providerPaymentId,
          method,
          verified: true,
        });
        await afterPaymentPaid(result, { source: "webhook", ip });
        return {
          ok: true,
          event: eventName,
          orderId: result.order.id,
          paymentStatus: result.payment.status,
          alreadyProcessed: result.alreadyProcessed,
        };
      }

      if (eventName === "payment.failed") {
        const entity = evt?.payload?.payment?.entity;
        const providerOrderId = entity?.order_id;
        if (typeof providerOrderId !== "string") return { ok: true, ignored: true };
        const reason =
          [entity?.error_code, entity?.error_reason, entity?.error_description].filter(Boolean).join(": ") || "Payment failed";
        const updated = await markPaymentFailed(providerOrderId, String(reason));
        return { ok: true, event: eventName, status: updated?.status ?? "unknown" };
      }

      return { ok: true, ignored: true, event: eventName || "unknown" };
    },
    {
      parse: "text",
      rateLimit: { max: 240, windowSec: 60, scope: "payment.webhook" },
      detail: { summary: "Razorpay webhook receiver (HMAC signature verified)" },
    },
  )
  /** Public hosted checkout page (capability token in the URL). */
  .get(
    "/pay/:token",
    async ({ params, set }) => {
      const [row] = await db
        .select({ p: payment, o: order })
        .from(payment)
        .innerJoin(order, eq(order.id, payment.orderId))
        .where(eq(payment.payToken, params.token));
      set.headers["content-type"] = "text/html; charset=utf-8";
      set.headers["cache-control"] = "no-store";
      if (!row) {
        set.status = 404;
        return payNotFoundPage();
      }
      return payPage(row.p, row.o, razorpayConfig());
    },
    {
      rateLimit: { max: 240, windowSec: 60, scope: "pay.view" },
      params: t.Object({ token: TokenT }),
    },
  );
