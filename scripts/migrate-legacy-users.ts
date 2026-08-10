/**
 * Legacy user migration — explicit, opt-in, dry-run by default.
 *
 * Grants `legacy_access` (source: legacy) to existing accounts that
 * predate commerce, so flipping COMMERCE_GATING=on cannot lock out
 * internal/test/early users unexpectedly. This is NEVER run
 * automatically, and it deliberately does NOT grant founder_access —
 * paid status is not silently handed to every Clerk account
 * (docs/entitlements.md).
 *
 * Usage:
 *   DATABASE_URL=postgres://… npx tsx scripts/migrate-legacy-users.ts            # dry run
 *   DATABASE_URL=postgres://… npx tsx scripts/migrate-legacy-users.ts --confirm  # apply
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, inArray } from "drizzle-orm";
import * as schema from "../db/schema";

const CONFIRM = process.argv.includes("--confirm");
const LEGACY_KEY = "legacy_access";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is required.");
    process.exit(1);
  }
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });

  const allUsers = await db
    .select({
      id: schema.users.id,
      clerkUserId: schema.users.clerkUserId,
      email: schema.users.email,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users);

  const clerkIds = allUsers.map((user) => user.clerkUserId);
  const existing = clerkIds.length
    ? await db
        .select({ clerkUserId: schema.entitlements.clerkUserId })
        .from(schema.entitlements)
        .where(inArray(schema.entitlements.clerkUserId, clerkIds))
    : [];
  const alreadyEntitled = new Set(existing.map((row) => row.clerkUserId));

  const candidates = allUsers.filter((user) => !alreadyEntitled.has(user.clerkUserId));

  console.log(`Users total:            ${allUsers.length}`);
  console.log(`Already have entitlements: ${alreadyEntitled.size}`);
  console.log(`Candidates for legacy_access: ${candidates.length}`);
  for (const user of candidates) {
    console.log(`  - ${user.clerkUserId} (created ${user.createdAt.toISOString()})`);
  }

  if (!CONFIRM) {
    console.log("\nDry run. Re-run with --confirm to grant legacy_access to the above.");
    await pool.end();
    return;
  }

  let granted = 0;
  for (const user of candidates) {
    await db
      .insert(schema.entitlements)
      .values({
        clerkUserId: user.clerkUserId,
        entitlementKey: LEGACY_KEY,
        sourceType: "legacy",
        status: "active",
      })
      .onConflictDoNothing();
    await db.insert(schema.commerceAuditEvents).values({
      actorType: "admin",
      actorId: "migrate-legacy-users-script",
      action: "entitlement.granted",
      targetType: "entitlement",
      targetId: user.clerkUserId,
      safeSummary: `Granted ${LEGACY_KEY} to pre-commerce user ${user.clerkUserId} via migration script`,
    });
    granted += 1;
  }
  console.log(`\nGranted legacy_access to ${granted} user(s).`);

  // Ensure the definition row exists so the key is self-describing.
  await db
    .insert(schema.entitlementDefinitions)
    .values({
      entitlementKey: LEGACY_KEY,
      name: "Legacy",
      description: "Internal/test accounts migrated by explicit script before commerce.",
      defaultAiAllowance: 0,
      isActive: 0,
    })
    .onConflictDoNothing();

  await pool.end();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Migration failed");
  process.exit(1);
});
