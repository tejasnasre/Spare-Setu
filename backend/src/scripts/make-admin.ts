/** Promote a user to Spare Setu staff.  Usage: bun run make-admin you@company.com [admin|verifier] */
import { eq } from "drizzle-orm";
import { client, db } from "../db";
import { user } from "../db/schema";
import { audit } from "../lib/audit";

const [email, role = "admin"] = process.argv.slice(2);
if (!email || !["admin", "verifier"].includes(role)) {
  console.error("Usage: bun run make-admin <email> [admin|verifier]");
  process.exit(1);
}
const r = await db.update(user).set({ role }).where(eq(user.email, email.toLowerCase())).returning({ id: user.id });
if (!r.length) console.error("No user with that email");
else {
  await audit({ action: "admin.role_granted", entityType: "user", entityId: r[0]!.id, meta: { role, via: "cli" } });
  console.log(`${email} is now ${role}`);
}
await client.close();
