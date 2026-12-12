/**
 * Apply drizzle/ migrations using the app's own DB client, so it works against
 * Neon and against the local docker DB (NEON_LOCAL_PROXY). Usage: bun run db:migrate
 */
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { db, pool } from "../db";

const started = performance.now();
await migrate(db, { migrationsFolder: "./drizzle" });
console.log(`Migrations applied in ${Math.round(performance.now() - started)} ms`);
await pool.end();
