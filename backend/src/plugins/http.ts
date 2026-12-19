/**
 * Cross-cutting HTTP concerns: request id, client IP, security headers,
 * global + per-route rate limits, uniform error envelope, access logging.
 */
import { Elysia } from "elysia";
import { AppError, pgCode, tooMany } from "../lib/errors";
import { rateLimit } from "../lib/rate-limit";
import { log } from "../lib/logger";
import { env } from "../config/env";

export function clientIp(request: Request, server: { requestIP(r: Request): { address: string } | null } | null): string {
  if (env.trustProxy) {
    const xff = request.headers.get("x-forwarded-for");
    if (xff) return xff.split(",")[0]!.trim();
  }
  return server?.requestIP(request)?.address ?? "unknown";
}

export type RateRule = { max: number; windowSec: number; scope?: string };

export const http = new Elysia({ name: "http" })
  .derive({ as: "global" }, ({ request, server }) => ({
    requestId: request.headers.get("x-request-id")?.slice(0, 64) || Bun.randomUUIDv7(),
    ip: clientIp(request, server as never),
    startedAt: performance.now(),
  }))
  .onRequest(({ set, request }) => {
    const pathname = new URL(request.url).pathname;
    set.headers["x-content-type-options"] = "nosniff";
    set.headers["x-frame-options"] = "DENY";
    // YouTube iframe embeds on `/` require an origin referrer to avoid Error 153; API routes stay `no-referrer`.
    set.headers["referrer-policy"] = pathname === "/" ? "strict-origin-when-cross-origin" : "no-referrer";
    set.headers["cross-origin-resource-policy"] = "same-site";
    // Public rider tracking page shares location from the browser; everything else denies geolocation.
    set.headers["permissions-policy"] = pathname.startsWith("/track/") ? "geolocation=(self)" : "camera=(), microphone=(), geolocation=()";
    if (env.isProd) set.headers["strict-transport-security"] = "max-age=63072000; includeSubDomains";
  })
  // Global per-IP ceiling to blunt scraping / floods. Routes add tighter, per-user limits.
  .onBeforeHandle({ as: "global" }, async ({ ip, path, set }) => {
    if (path === "/health") return;
    const r = await rateLimit(`ip:${ip}`, 300, 60);
    set.headers["x-ratelimit-remaining"] = String(r.remaining);
    if (!r.allowed) {
      set.headers["retry-after"] = String(r.resetSec);
      throw tooMany(r.resetSec);
    }
  })
  .macro({
    /** Per-route limit, keyed by user when signed in else IP: `{ rateLimit: { max: 10, windowSec: 60 } }`. */
    rateLimit: (rule: RateRule) => ({
      async beforeHandle(ctx: any) {
        const who = ctx.user?.id ?? ctx.ip;
        const r = await rateLimit(`${rule.scope ?? ctx.path}:${who}`, rule.max, rule.windowSec);
        if (!r.allowed) {
          ctx.set.headers["retry-after"] = String(r.resetSec);
          throw tooMany(r.resetSec);
        }
      },
    }),
  })
  .onAfterResponse({ as: "global" }, ({ request, path, set, requestId, startedAt }) => {
    log.info("http", {
      rid: requestId,
      m: request.method,
      p: path,
      s: typeof set.status === "number" ? set.status : 200,
      ms: Math.round(performance.now() - (startedAt ?? performance.now())),
    });
  })
  .onError({ as: "global" }, ({ error, code, set, requestId, path }) => {
    if (error instanceof AppError) {
      set.status = error.status;
      return { error: { code: error.code, message: error.message, details: error.details, requestId } };
    }
    if (code === "VALIDATION") {
      set.status = 422;
      const all = (error as any).all ?? [];
      return {
        error: {
          code: "VALIDATION",
          message: "Some fields are invalid",
          details: all.map((e: any) => ({ path: e.path, message: e.summary ?? e.message })),
          requestId,
        },
      };
    }
    if (code === "NOT_FOUND") {
      set.status = 404;
      return { error: { code: "NOT_FOUND", message: "Route not found", requestId } };
    }
    if (code === "PARSE") {
      set.status = 400;
      return { error: { code: "BAD_REQUEST", message: "Malformed request body", requestId } };
    }
    const pg = pgCode(error);
    if (pg.code === "23505") {
      set.status = 409;
      return { error: { code: "CONFLICT", message: "This record already exists", details: { constraint: pg.constraint }, requestId } };
    }
    if (pg.code === "23514" || pg.code === "22P02") {
      set.status = 422;
      return { error: { code: "UNPROCESSABLE", message: "Value violates a data rule", details: { constraint: pg.constraint }, requestId } };
    }
    if (pg.code === "23503") {
      set.status = 422;
      return { error: { code: "UNPROCESSABLE", message: "Referenced record does not exist", details: { constraint: pg.constraint }, requestId } };
    }
    log.error("unhandled", { rid: requestId, p: path, err: String(error), stack: (error as Error)?.stack?.split("\n").slice(0, 6).join(" | ") });
    set.status = 500;
    return { error: { code: "INTERNAL", message: "Something went wrong. Please try again.", requestId } };
  });
