/**
 * Shared by the end-to-end suites: drives the API in-process against a real Postgres
 * (docker-compose.dev.yml). Only call it when E2E=1, because it needs DATABASE_URL.
 */
import { expect } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { gstinChecksum } from "../src/lib/validators/india";

export type CallOptions = { cookie?: string; org?: string; body?: unknown; raw?: string; headers?: Record<string, string> };
export type Reply = { status: number; json: any; text: string; headers: Headers };

const randomPan = () => {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const r = (n: number) => Array.from({ length: n }, () => L[Math.floor(Math.random() * L.length)]).join("");
  return `${r(3)}C${r(1)}${String(Math.floor(Math.random() * 9000) + 1000)}${r(1)}`;
};

const randomGstin = () => {
  const base = `27${randomPan()}1Z`;
  return base + gstinChecksum(base);
};

export async function harness() {
  const { app } = await import("../src/index");
  const { db } = await import("../src/db");
  const S = await import("../src/db/schema");
  const run = Date.now().toString(36);

  const call = async (method: string, path: string, opts: CallOptions = {}): Promise<Reply> => {
    const res = await app.handle(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          ...(opts.raw === undefined ? { "content-type": "application/json" } : {}),
          origin: "http://localhost:3000",
          ...(opts.cookie ? { cookie: opts.cookie } : {}),
          ...(opts.org ? { "x-organization-id": opts.org } : {}),
          ...(opts.headers ?? {}),
        },
        body: opts.raw !== undefined ? opts.raw : opts.body === undefined ? undefined : JSON.stringify(opts.body),
      }),
    );
    const text = await res.text();
    let json: any = text;
    try { json = JSON.parse(text); } catch { /* HTML page */ }
    return { status: res.status, json, text, headers: res.headers };
  };

  /** Verified account, signed in. `role` must be set before sign-in: sessions are cookie-cached for 5 minutes. */
  const signUp = async (name: string, role?: string) => {
    const email = `${name}-${run}@example.com`;
    const r = await call("POST", "/api/auth/sign-up/email", { body: { email, password: "correct-horse-battery", name } });
    expect(r.status).toBe(200);
    await db.update(S.user).set({ emailVerified: true, ...(role ? { role } : {}) }).where(eq(S.user.email, email));
    const s = await call("POST", "/api/auth/sign-in/email", { body: { email, password: "correct-horse-battery" } });
    expect(s.status).toBe(200);
    const cookie = s.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    return { email, cookie, id: s.json.user.id as string };
  };

  const bizBody = (type: string, name: string, lat: number, lng: number) => ({
    businessType: type,
    legalName: `${name} Pvt Ltd`,
    tradeName: name,
    constitution: "private_limited",
    gstin: randomGstin(),
    addressLine1: "Plot 12, MIDC Hingna",
    city: "Nagpur",
    district: "Nagpur",
    pincode: "440016",
    lat,
    lng,
    contactPhone: "98765 43210",
    contactEmail: `${name.toLowerCase().replace(/\s/g, "")}@example.com`,
    offersDelivery: true,
    deliveryRadiusKm: 20,
    acceptTerms: true,
  });

  /** Skip the KYB review where a test isn't about it. */
  const verify = (orgs: string[]) => db.update(S.businessProfile).set({ verificationStatus: "verified" }).where(inArray(S.businessProfile.organizationId, orgs));

  return { db, S, run, call, signUp, bizBody, verify };
}
