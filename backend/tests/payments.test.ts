import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { createRazorpayOrder, formatPaiseInr, isPaymentsEnabled, isWebhookEnabled, presentPayment, razorpayPaymentSignature, verifyRazorpayPaymentSignature, verifyRazorpayWebhookSignature, type RazorpayConfig } from "../src/lib/payments";
import { AppError } from "../src/lib/errors";

const cfg: RazorpayConfig = {
  keyId: "rzp_test_key",
  keySecret: "test_secret",
  webhookSecret: "test_webhook_secret",
  apiBaseUrl: "http://razorpay.test",
  timeoutMs: 2000,
};

describe("payment gateway gating", () => {
  test("online payments are disabled without both API keys", () => {
    expect(isPaymentsEnabled({ ...cfg, keyId: "", keySecret: "" })).toBe(false);
    expect(isPaymentsEnabled({ ...cfg, keySecret: "" })).toBe(false);
    expect(isPaymentsEnabled({ ...cfg, keyId: "" })).toBe(false);
    expect(isPaymentsEnabled(cfg)).toBe(true);
  });

  test("webhooks also require the webhook secret", () => {
    expect(isWebhookEnabled({ ...cfg, webhookSecret: "" })).toBe(false);
    expect(isWebhookEnabled(cfg)).toBe(true);
  });
});

describe("Razorpay signature verification", () => {
  test("checkout signature matches HMAC-SHA256(order_id|payment_id, key_secret)", () => {
    const sig = razorpayPaymentSignature("order_ABC123", "pay_XYZ789", cfg.keySecret);
    expect(sig).toHaveLength(64);
    expect(verifyRazorpayPaymentSignature({ orderId: "order_ABC123", paymentId: "pay_XYZ789", signature: sig, secret: cfg.keySecret })).toBe(true);
  });

  test("rejects tampered order id, payment id or signature", () => {
    const sig = razorpayPaymentSignature("order_ABC123", "pay_XYZ789", cfg.keySecret);
    expect(verifyRazorpayPaymentSignature({ orderId: "order_OTHER", paymentId: "pay_XYZ789", signature: sig, secret: cfg.keySecret })).toBe(false);
    expect(verifyRazorpayPaymentSignature({ orderId: "order_ABC123", paymentId: "pay_OTHER", signature: sig, secret: cfg.keySecret })).toBe(false);
    expect(verifyRazorpayPaymentSignature({ orderId: "order_ABC123", paymentId: "pay_XYZ789", signature: sig, secret: "wrong_secret" })).toBe(false);
    expect(verifyRazorpayPaymentSignature({ orderId: "order_ABC123", paymentId: "pay_XYZ789", signature: sig.slice(0, 63) + (sig.endsWith("0") ? "1" : "0"), secret: cfg.keySecret })).toBe(false);
    expect(verifyRazorpayPaymentSignature({ orderId: "", paymentId: "", signature: "", secret: "" })).toBe(false);
  });

  test("webhook signature is HMAC-SHA256 over the raw body", () => {
    const raw = '{"event":"payment.captured","payload":{}}';
    const sig = createHmac("sha256", cfg.webhookSecret).update(raw).digest("hex");
    expect(verifyRazorpayWebhookSignature(raw, sig, cfg.webhookSecret)).toBe(true);
    expect(verifyRazorpayWebhookSignature(raw + " ", sig, cfg.webhookSecret)).toBe(false);
    expect(verifyRazorpayWebhookSignature(raw, sig, "other_secret")).toBe(false);
    expect(verifyRazorpayWebhookSignature("", sig, cfg.webhookSecret)).toBe(false);
  });
});

describe("Razorpay order creation", () => {
  test("sends Basic auth + amount in paise and parses the provider order", async () => {
    let captured: any = null;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      captured = { url, init, body: JSON.parse(String(init.body)) };
      return Response.json({ id: "order_ABC123", amount: 118000, currency: "INR", status: "created" }, { status: 200 });
    }) as unknown as typeof fetch;

    const res = await createRazorpayOrder(cfg, {
      amountPaise: 118000,
      currency: "INR",
      receipt: "ORD-ABCDEFG",
      notes: { orderCode: "ORD-ABCDEFG" },
      fetchImpl: fakeFetch,
    });
    expect(res).toEqual({ id: "order_ABC123", amount: 118000, currency: "INR", status: "created" });
    expect(captured.url).toBe("http://razorpay.test/v1/orders");
    expect(captured.init.method).toBe("POST");
    expect(captured.init.headers.Authorization).toBe(`Basic ${Buffer.from("rzp_test_key:test_secret").toString("base64")}`);
    expect(captured.body).toEqual({
      amount: 118000,
      currency: "INR",
      receipt: "ORD-ABCDEFG",
      notes: { orderCode: "ORD-ABCDEFG" },
    });
  });

  test("disabled gateway throws 503 without calling the provider", async () => {
    let called = false;
    const fakeFetch = (async () => {
      called = true;
      return Response.json({});
    }) as unknown as typeof fetch;
    await expect(
      createRazorpayOrder({ ...cfg, keySecret: "" }, { amountPaise: 1000, currency: "INR", receipt: "x", fetchImpl: fakeFetch }),
    ).rejects.toMatchObject({ status: 503, code: "PAYMENT_GATEWAY_DISABLED" });
    expect(called).toBe(false);
  });

  test("provider error, network failure and bad payload map to 502", async () => {
    const failFetch = (async () => Response.json({ error: { description: "Authentication failed" } }, { status: 401 })) as unknown as typeof fetch;
    await expect(createRazorpayOrder(cfg, { amountPaise: 1000, currency: "INR", receipt: "x", fetchImpl: failFetch })).rejects.toMatchObject({
      status: 502,
      code: "PAYMENT_GATEWAY_ERROR",
    });
    const networkFetch = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(createRazorpayOrder(cfg, { amountPaise: 1000, currency: "INR", receipt: "x", fetchImpl: networkFetch })).rejects.toMatchObject({
      status: 502,
      code: "PAYMENT_GATEWAY_ERROR",
    });
    const badFetch = (async () => Response.json({ id: "not-an-order" })) as unknown as typeof fetch;
    const err = await createRazorpayOrder(cfg, { amountPaise: 1000, currency: "INR", receipt: "x", fetchImpl: badFetch }).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("PAYMENT_GATEWAY_ERROR");
  });
});

describe("payment presentation", () => {
  const row = {
    id: "pay-row-1",
    orderId: "ord-1",
    provider: "razorpay",
    providerOrderId: "order_ABC123",
    providerPaymentId: null,
    status: "created" as const,
    amountPaise: 118000,
    currency: "INR",
    payToken: "b".repeat(32),
    method: null,
    failureReason: null,
    verifiedAt: null,
    paidAt: null,
    createdAt: new Date("2026-12-18T10:00:00Z"),
    updatedAt: new Date("2026-12-18T10:00:00Z"),
  };

  test("exposes checkoutUrl with a hashed token but not the raw token field", () => {
    const p = presentPayment(row);
    expect(p.checkoutUrl).toMatch(new RegExp(`/pay/${"b".repeat(32)}$`));
    expect(p.checkoutUrl).toContain("/pay/");
    expect("payToken" in p).toBe(false);
    expect(p).toMatchObject({ providerOrderId: "order_ABC123", amountPaise: 118000, status: "created" });
  });

  test("formats paise as Indian rupees", () => {
    expect(formatPaiseInr(118000)).toContain("1,180");
    expect(formatPaiseInr(118000)).toContain("₹");
  });
});
