/**
 * Neon Postgres via the WebSocket-pooled driver. Unlike neon-http, this supports
 * real interactive transactions, which order placement / stock reservation need.
 */
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";
import { env } from "../config/env";

neonConfig.webSocketConstructor = WebSocket;

// Local development against docker-compose.dev.yml (plain Postgres behind Neon's wsproxy).
if (process.env.NEON_LOCAL_PROXY && !env.isProd) {
  const proxy = process.env.NEON_LOCAL_PROXY;
  neonConfig.wsProxy = () => `${proxy}/v1`;
  neonConfig.useSecureWebSocket = false;
  neonConfig.pipelineTLS = false;
  neonConfig.pipelineConnect = false;
}

export const pool = new Pool({ connectionString: env.databaseUrl, max: Number(process.env.DB_POOL_MAX ?? 10) });
export const db = drizzle(pool, { schema, casing: "snake_case" });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
