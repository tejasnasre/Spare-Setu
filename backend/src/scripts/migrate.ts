/**
 * Apply drizzle/ migrations using the app's own DB client, so it works against
 * Supabase and the local docker DB. Usage: bun run db:migrate (prod: bun run prod:migrate)
 */
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { client, db } from "../db";

const started = performance.now();
await migrate(db, { migrationsFolder: "./drizzle" });
console.log(`Migrations applied in ${Math.round(performance.now() - started)} ms`);
await client.close();
