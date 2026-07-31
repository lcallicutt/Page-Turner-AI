import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  publishingRequirementReferences,
  type PublishingRequirementReference,
} from "@/db/schema";
import { REQUIREMENT_SEEDS } from "./requirement-seeds";

/**
 * Requirement references — the data layer behind every "current KDP
 * rule" the product mentions.
 *
 * Rules: a reference is shown with its official source URL and its
 * last-verified date; a reference never verified says so; and consumers
 * treat `outdated`/`needs_review` as a visible warning, not something to
 * hide. There is deliberately no admin UI — the update process is a seed
 * edit with a version bump, reviewed like any other code change
 * (docs/requirement-references.md).
 */

/** Active references, optionally narrowed by category and format. */
export async function listActiveRequirements(filters: {
  categories?: string[];
  format?: string;
  marketplace?: string;
}): Promise<PublishingRequirementReference[]> {
  const db = getDb();
  const conditions = [eq(publishingRequirementReferences.isActive, true)];
  if (filters.categories?.length) {
    conditions.push(inArray(publishingRequirementReferences.category, filters.categories));
  }
  if (filters.marketplace) {
    conditions.push(eq(publishingRequirementReferences.marketplace, filters.marketplace));
  }
  const rows = await db
    .select()
    .from(publishingRequirementReferences)
    .where(and(...conditions));

  // Format filtering keeps "all" rows: a rule about metadata applies to
  // every edition even when the author is publishing only one.
  return filters.format
    ? rows.filter((row) => row.format === "all" || row.format === filters.format)
    : rows;
}

export async function findRequirement(
  requirementKey: string,
): Promise<PublishingRequirementReference | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(publishingRequirementReferences)
    .where(
      and(
        eq(publishingRequirementReferences.requirementKey, requirementKey),
        eq(publishingRequirementReferences.isActive, true),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Idempotent seed: inserts any (key, version) not already present and
 * never overwrites an existing row — a row may carry a verification an
 * operator performed, and re-seeding must not erase that.
 */
export async function seedRequirementReferences(): Promise<number> {
  const db = getDb();
  let inserted = 0;
  for (const seed of REQUIREMENT_SEEDS) {
    const [existing] = await db
      .select({ id: publishingRequirementReferences.id })
      .from(publishingRequirementReferences)
      .where(
        and(
          eq(publishingRequirementReferences.requirementKey, seed.requirementKey),
          eq(publishingRequirementReferences.version, seed.version ?? 1),
        ),
      )
      .limit(1);
    if (existing) continue;
    await db.insert(publishingRequirementReferences).values(seed);
    inserted += 1;
  }
  return inserted;
}

/** Whether a reference should be shown with an outdated/unverified warning. */
export function requirementNeedsWarning(
  reference: Pick<PublishingRequirementReference, "verificationStatus" | "lastVerifiedAt">,
): boolean {
  return (
    reference.verificationStatus !== "verified" || reference.lastVerifiedAt === null
  );
}
