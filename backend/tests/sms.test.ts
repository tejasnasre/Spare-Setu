import { describe, expect, test } from "bun:test";
import { orderPlacedSms, requestAlertSms } from "../src/lib/sms";
import { notifyOrgSmsFallback } from "../src/lib/notify";

describe("SMS alert copy", () => {
  test("builds a short line-down request alert with a quote link", () => {
    const text = requestAlertSms({
      code: "REQ-1001",
      title: "SKF 6205 bearing",
      quantity: 2,
      unit: "pcs",
      urgency: "line_down",
      stockMatch: true,
      requestId: "req-1",
      appUrl: "https://app.sparesetu.in/",
    });
    expect(text).toContain("LINE DOWN");
    expect(text).toContain("2 pcs SKF 6205 bearing");
    expect(text).toContain("(matches your stock)");
    expect(text).toContain("https://app.sparesetu.in/incoming/req-1");
  });

  test("builds a regular request alert and truncates long titles", () => {
    const longTitle = "A".repeat(90);
    const text = requestAlertSms({
      code: "REQ-1002",
      title: longTitle,
      quantity: 1,
      unit: "pcs",
      urgency: "urgent",
      requestId: "req-2",
      appUrl: "sparesetu://",
    });
    expect(text).toStartWith("Spare Setu:");
    expect(text).not.toContain("A".repeat(61));
    expect(text).toContain("...");
    expect(text).toContain("sparesetu://incoming/req-2");
  });

  test("builds an order alert for sellers", () => {
    const text = orderPlacedSms({
      code: "ORD-77",
      quantity: 3,
      description: "SKF 6205-2RSH deep groove ball bearing",
      orderId: "ord-1",
      appUrl: "sparesetu://",
    });
    expect(text).toContain("Spare Setu order ORD-77: 3 x SKF 6205-2RSH");
    expect(text).toContain("orders/ord-1");
  });
});

describe("SMS fallback when a supplier has no app", () => {
  test("sends to the business contact phone when no member has a push token", async () => {
    const sent: unknown[] = [];
    const ok = await notifyOrgSmsFallback(
      "org-1",
      ["user-1", "user-2"],
      { text: "New request", tag: "request_new" },
      {
        hasPush: async () => false,
        contactPhone: async () => "+919876543210",
        send: (input) => sent.push(input),
      },
    );
    expect(ok).toBe(true);
    expect(sent).toEqual([{ to: "+919876543210", text: "New request", tag: "request_new" }]);
  });

  test("does not SMS when the supplier already has the app (push token)", async () => {
    let called = false;
    const ok = await notifyOrgSmsFallback(
      "org-1",
      ["user-1"],
      { text: "New request" },
      {
        hasPush: async () => true,
        contactPhone: async () => "+919876543210",
        send: () => {
          called = true;
        },
      },
    );
    expect(ok).toBe(false);
    expect(called).toBe(false);
  });

  test("no-ops when the business has no contact phone", async () => {
    let called = false;
    const ok = await notifyOrgSmsFallback(
      "org-1",
      ["user-1"],
      { text: "New request" },
      {
        hasPush: async () => false,
        contactPhone: async () => null,
        send: () => {
          called = true;
        },
      },
    );
    expect(ok).toBe(false);
    expect(called).toBe(false);
  });
});
