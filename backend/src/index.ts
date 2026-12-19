import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { env } from "./config/env";
import { http } from "./plugins/http";
import { authRoutes, context } from "./plugins/context";
import { businessModule } from "./modules/business";
import { mediaModule } from "./modules/media";
import { metaModule, catalogModule } from "./modules/catalog";
import { inventoryModule } from "./modules/inventory";
import { requestsModule } from "./modules/requests";
import { quotesModule } from "./modules/quotes";
import { ordersModule } from "./modules/orders";
import { deliveryModule } from "./modules/delivery";
import { paymentsModule } from "./modules/payments";
import { messagingModule } from "./modules/messaging";
import { meModule } from "./modules/me";
import { adminModule } from "./modules/admin";
import { browseModule } from "./modules/browse";
import { aiModule } from "./modules/ai";
import { substitutesModule } from "./modules/substitutes";
import { landingModule } from "./modules/landing";
import { startJobs } from "./jobs/sweeper";
import { client } from "./db";
import { log } from "./lib/logger";
import { connectRedis, redis, redisPing } from "./lib/rate-limit";

export const app = new Elysia({ serve: { maxRequestBodySize: 6 * 1024 * 1024 } })
  .use(
    cors({
      // Native apps don't send Origin; browsers (admin console / Expo web) must be allow-listed.
      origin: env.corsOrigins.length ? env.corsOrigins : !env.isProd,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization", "X-Organization-Id", "X-Request-Id"],
      maxAge: 600,
    }),
  )
  .use(http)
  .use(authRoutes)
  .use(context)
  .get("/health", async ({ set }) => {
    const t = performance.now();
    const [dbOk, cache] = await Promise.all([
      client`select 1`.then(() => true, () => false),
      redisPing(),
    ]);
    // Redis down is degraded (rate limits fall back to memory), not fatal.
    if (!dbOk) set.status = 503;
    return {
      ok: dbOk,
      db: dbOk ? "up" : "down",
      dbMs: Math.round(performance.now() - t),
      redis: cache === null ? "not_configured" : cache.ok ? "up" : "down",
      rateLimitStore: cache?.ok ? "redis" : "memory",
    };
  })
  .use(browseModule)
  .use(metaModule)
  .use(catalogModule)
  .use(businessModule)
  .use(mediaModule)
  .use(inventoryModule)
  .use(requestsModule)
  .use(quotesModule)
  .use(ordersModule)
  .use(deliveryModule)
  .use(paymentsModule)
  .use(messagingModule)
  .use(meModule)
  .use(adminModule)
  .use(aiModule)
  .use(substitutesModule)
  .use(landingModule);

if (import.meta.main) {
  await connectRedis();
  app.listen(env.port);
  const stopJobs = process.env.DISABLE_JOBS === "true" ? () => {} : startJobs();
  log.info("api.started", { url: String(app.server?.url), env: env.isProd ? "production" : "development" });

  const shutdown = async (sig: string) => {
    log.info("api.shutdown", { sig });
    stopJobs();
    await app.stop();
    await client.close();
    redis?.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}
