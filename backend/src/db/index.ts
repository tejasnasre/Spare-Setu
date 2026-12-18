/**
 * Postgres via Bun's built-in client (Bun.sql). Works against Supabase in
 * production and the local docker Postgres in development. Real interactive
 * transactions are supported, which order placement / stock reservation need.
 *
 * Production must use Supabase's *session* pooler (port 5432) or the direct
 * connection, not the transaction pooler (6543): the sweeper holds a
 * session-level advisory lock, which transaction pooling would break.
 */
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import * as schema from "./schema";
import { env } from "../config/env";

export const client = new SQL(env.databaseUrl, { max: Number(process.env.DB_POOL_MAX ?? 10) });
export const db = drizzle({ client, schema, casing: "snake_case" });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
