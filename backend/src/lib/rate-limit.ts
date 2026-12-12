/**
 * Fixed-window rate limiter with two backends:
 *  - Redis (Bun.redis) when REDIS_URL is set — correct across many API instances.
 *  - In-process memory otherwise — fine for a single instance / development.
 */
import { env } from "../config/env";
import { log } from "./logger";

export type RateResult = { allowed: boolean; remaining: number; resetSec: number };

interface Store {
  hit(key: string, windowSec: number): Promise<{ count: number; ttlSec: number }>;
}

class MemoryStore implements Store {
  private m = new Map<string, { count: number; resetAt: number }>();
  constructor() {
    setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.m) if (v.resetAt <= now) this.m.delete(k);
    }, 60_000).unref?.();
  }
  async hit(key: string, windowSec: number) {
    const now = Date.now();
    let e = this.m.get(key);
    if (!e || e.resetAt <= now) {
      e = { count: 0, resetAt: now + windowSec * 1000 };
      this.m.set(key, e);
    }
    e.count++;
    return { count: e.count, ttlSec: Math.ceil((e.resetAt - now) / 1000) };
  }
}

// Atomic INCR + EXPIRE + TTL in one round trip. Also heals keys that somehow lost their TTL,
// so a key can never get stuck and block someone forever.
const HIT_LUA = `
local c = redis.call('INCR', KEYS[1])
local t = redis.call('TTL', KEYS[1])
if t < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]); t = tonumber(ARGV[1]) end
return {c, t}`;

class RedisStore implements Store {
  constructor(private client: Bun.RedisClient) {}
  async hit(key: string, windowSec: number) {
    if (!this.client.connected) await this.client.connect(); // covers entrypoints that skip connectRedis()
    const [count, ttl] = (await this.client.send("EVAL", [HIT_LUA, "1", key, String(windowSec)])) as [number, number];
    return { count, ttlSec: ttl > 0 ? ttl : windowSec };
  }
}

export const redis = env.redisUrl ? new Bun.RedisClient(env.redisUrl, { autoReconnect: true, enableOfflineQueue: false }) : null;

/** Connect eagerly at boot (offline queue is off, so commands before connect would fail). */
export async function connectRedis() {
  if (!redis) return;
  try {
    await redis.connect();
    log.info("redis.connected");
  } catch (e) {
    log.warn("redis.connect_failed", { err: String(e), fallback: "memory" });
  }
}

/** For /health. null = Redis not configured. */
export async function redisPing(): Promise<{ ok: boolean; ms: number } | null> {
  if (!redis) return null;
  const t = performance.now();
  try {
    await redis.send("PING", []);
    return { ok: true, ms: Math.round(performance.now() - t) };
  } catch {
    return { ok: false, ms: Math.round(performance.now() - t) };
  }
}

const store: Store = redis ? new RedisStore(redis) : new MemoryStore();
const fallback = new MemoryStore();
let lastStoreWarn = 0;

export async function rateLimit(key: string, max: number, windowSec: number): Promise<RateResult> {
  let r: { count: number; ttlSec: number };
  try {
    r = await store.hit(`rl:${key}`, windowSec);
  } catch (e) {
    // Never take the API down because Redis is unavailable; degrade to local limits.
    if (Date.now() - lastStoreWarn > 30_000) {
      lastStoreWarn = Date.now();
      log.warn("ratelimit.store_error", { err: String(e), fallback: "memory" });
    }
    r = await fallback.hit(`rl:${key}`, windowSec);
  }
  return { allowed: r.count <= max, remaining: Math.max(0, max - r.count), resetSec: r.ttlSec };
}
