/** Typed application error. Everything the API rejects goes through this shape. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export const badRequest = (msg: string, details?: unknown) => new AppError(400, "BAD_REQUEST", msg, details);
export const unauthorized = (msg = "Sign in required") => new AppError(401, "UNAUTHORIZED", msg);
export const forbidden = (msg = "You don't have permission to do this") => new AppError(403, "FORBIDDEN", msg);
export const notFound = (what = "Resource") => new AppError(404, "NOT_FOUND", `${what} not found`);
export const conflict = (msg: string, details?: unknown) => new AppError(409, "CONFLICT", msg, details);
export const unprocessable = (msg: string, details?: unknown) => new AppError(422, "UNPROCESSABLE", msg, details);
export const tooMany = (retryAfterSec: number) => new AppError(429, "RATE_LIMITED", "Too many requests, slow down", { retryAfterSec });

const SQLSTATE = /^[0-9A-Z]{5}$/;

/**
 * Extract the Postgres SQLSTATE from a (possibly Drizzle-wrapped) error.
 * Bun.sql puts it on `errno` (its `code` is ERR_POSTGRES_SERVER_ERROR); pg-style drivers use `code`.
 */
export function pgCode(err: unknown): { code?: string; constraint?: string } {
  let e: any = err;
  for (let i = 0; i < 4 && e; i++) {
    if (typeof e.errno === "string" && SQLSTATE.test(e.errno)) return { code: e.errno, constraint: e.constraint };
    if (typeof e.code === "string" && SQLSTATE.test(e.code)) return { code: e.code, constraint: e.constraint };
    e = e.cause;
  }
  return {};
}
