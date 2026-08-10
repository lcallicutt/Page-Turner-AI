import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, type DbExecutor } from "@/lib/db";
import {
  commerceMemberships,
  commerceProducts,
  commercePurchases,
  entitlementDefinitions,
  entitlements,
  type CommerceProviderId,
  type EntitlementRow,
  type EntitlementSourceType,
  type EntitlementStatus,
} from "@/db/schema";
import { getCommerceEnv } from "@/lib/env";
import { recordCommerceAudit, type CommerceActorType } from "./audit";
import { CREATOR_ACCESS, FOUNDER_ACCESS, LEGACY_ACCESS } from "./types";

/**
 * The canonical entitlement service. Everything that decides access reads
 * THIS module; nothing here talks to a commerce provider. Deterministic:
 * the same database state always produces the same answers.
 *
 * One row per (user, entitlement key) — grants revive/refresh the row,
 * revocations and suspensions mutate its status, and the audit trail
 * records each transition with an actor and a reason.
 */

export interface EntitlementSummary {
  entitlementKey: string;
  status: EntitlementStatus;
  sourceType: EntitlementSourceType;
  grantedAt: Date;
  revokedAt: Date | null;
  revocationReason: string | null;
  endsAt: Date | null;
}

/** All entitlement rows for a user, active or not (account/billing UI). */
export async function getUserEntitlements(clerkUserId: string): Promise<EntitlementSummary[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(entitlements)
    .where(eq(entitlements.clerkUserId, clerkUserId));
  return rows.map(summarize);
}

/**
 * Is an entitlement active right now? An "active" row with an `ends_at`
 * in the past answers false (belt and braces — expiry is also moved to
 * "expired" status by recompute). Founder access has no ends_at: a
 * one-time purchase never lapses from time alone.
 */
export async function hasEntitlement(
  clerkUserId: string,
  entitlementKey: string,
): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ status: entitlements.status, endsAt: entitlements.endsAt })
    .from(entitlements)
    .where(
      and(
        eq(entitlements.clerkUserId, clerkUserId),
        eq(entitlements.entitlementKey, entitlementKey),
      ),
    )
    .limit(1);
  if (!row || row.status !== "active") return false;
  if (row.endsAt && row.endsAt.getTime() < Date.now()) return false;
  return true;
}

export interface GrantEntitlementInput {
  clerkUserId: string;
  entitlementKey: string;
  sourceType: EntitlementSourceType;
  sourceId?: string | null;
  sourceProvider?: CommerceProviderId | null;
  status?: EntitlementStatus;
  endsAt?: Date | null;
  actorType: CommerceActorType;
  actorId?: string | null;
  reason: string;
}

/**
 * Grant (or re-activate) an entitlement. Idempotent by the (user, key)
 * unique constraint: a duplicate grant updates the existing row rather
 * than inserting a second one, so a redelivered webhook can never
 * double-grant. Re-granting a revoked entitlement is an explicit,
 * audited transition (used by dispute resolution and admin restore).
 */
export async function grantEntitlement(
  input: GrantEntitlementInput,
  executor?: DbExecutor,
): Promise<EntitlementRow> {
  const db = executor ?? getDb();
  const status = input.status ?? "active";
  const now = new Date();

  const [row] = await db
    .insert(entitlements)
    .values({
      clerkUserId: input.clerkUserId,
      entitlementKey: input.entitlementKey,
      sourceType: input.sourceType,
      sourceId: input.sourceId ?? null,
      sourceProvider: input.sourceProvider ?? null,
      status,
      endsAt: input.endsAt ?? null,
      grantedAt: now,
      revokedAt: null,
      revocationReason: null,
    })
    .onConflictDoUpdate({
      target: [entitlements.clerkUserId, entitlements.entitlementKey],
      set: {
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        sourceProvider: input.sourceProvider ?? null,
        status,
        endsAt: input.endsAt ?? null,
        grantedAt: now,
        revokedAt: null,
        revocationReason: null,
        updatedAt: now,
      },
    })
    .returning();

  await recordCommerceAudit(
    {
      actorType: input.actorType,
      actorId: input.actorId,
      action: "entitlement.granted",
      targetType: "entitlement",
      targetId: row.id,
      safeSummary: `Granted ${input.entitlementKey} (${status}) to user ${input.clerkUserId} via ${input.sourceType}: ${input.reason}`,
    },
    executor,
  );

  return row;
}

export interface RevokeEntitlementInput {
  clerkUserId: string;
  entitlementKey: string;
  /** "revoked" for decisions, "inactive" for reversible suspensions. */
  status?: Extract<EntitlementStatus, "revoked" | "inactive" | "expired">;
  actorType: CommerceActorType;
  actorId?: string | null;
  reason: string;
}

/**
 * Revoke, suspend, or expire an entitlement. A no-op (with audit) when
 * the row does not exist. NEVER touches user content — revocation is an
 * access decision; books, projects, and manuscripts stay exactly where
 * they are.
 */
export async function revokeEntitlement(
  input: RevokeEntitlementInput,
  executor?: DbExecutor,
): Promise<EntitlementRow | null> {
  const db = executor ?? getDb();
  const status = input.status ?? "revoked";
  const now = new Date();

  const [row] = await db
    .update(entitlements)
    .set({
      status,
      revokedAt: now,
      revocationReason: input.reason,
      updatedAt: now,
    })
    .where(
      and(
        eq(entitlements.clerkUserId, input.clerkUserId),
        eq(entitlements.entitlementKey, input.entitlementKey),
      ),
    )
    .returning();

  await recordCommerceAudit(
    {
      actorType: input.actorType,
      actorId: input.actorId,
      action: status === "inactive" ? "entitlement.suspended" : "entitlement.revoked",
      targetType: "entitlement",
      targetId: row?.id ?? null,
      safeSummary: `${status === "inactive" ? "Suspended" : "Revoked"} ${input.entitlementKey} for user ${input.clerkUserId}: ${input.reason}`,
    },
    executor,
  );

  return row ?? null;
}

/**
 * Recompute a user's commerce-sourced entitlements from stored commerce
 * records. Used by reconciliation and dispute resolution: webhooks arrive
 * in any order, so the current-state rule is authoritative —
 *
 * - founder_access: active iff some recognized Founder purchase for this
 *   user has status "succeeded" or "partially_refunded"-under-review is
 *   NOT counted — only "succeeded" grants; refunded/disputed purchases
 *   leave the entitlement to the refund/dispute processors' recorded
 *   decision (this function will not resurrect a revoked entitlement
 *   unless a succeeded purchase exists again).
 * - creator_access (future): active iff an active recurring membership
 *   mapped to it exists; removed when none does.
 *
 * Admin/promotion/legacy entitlements are never touched here — they have
 * no commerce source to recompute from.
 */
export async function recomputeEntitlementsForUser(
  clerkUserId: string,
  options: { actorType: CommerceActorType; actorId?: string | null; reason: string },
): Promise<{ founderActive: boolean; creatorActive: boolean }> {
  const db = getDb();

  const purchases = await db
    .select({
      id: commercePurchases.id,
      status: commercePurchases.status,
      commerceProductId: commercePurchases.commerceProductId,
      provider: commercePurchases.provider,
    })
    .from(commercePurchases)
    .where(eq(commercePurchases.clerkUserId, clerkUserId));

  const memberships = await db
    .select()
    .from(commerceMemberships)
    .where(eq(commerceMemberships.clerkUserId, clerkUserId));

  // Products referenced by EITHER purchases or memberships — a
  // membership-only product must be visible here too.
  const productIds = [
    ...new Set(
      [
        ...purchases.map((p) => p.commerceProductId),
        ...memberships.map((m) => m.commerceProductId),
      ].filter((id): id is string => !!id),
    ),
  ];
  const products = productIds.length
    ? await db.select().from(commerceProducts).where(inArray(commerceProducts.id, productIds))
    : [];
  const productById = new Map(products.map((p) => [p.id, p]));

  const founderPurchase = purchases.find(
    (p) =>
      p.status === "succeeded" &&
      p.commerceProductId &&
      productById.get(p.commerceProductId)?.grantsEntitlementKey === FOUNDER_ACCESS,
  );

  const creatorMembership = memberships.find((m) => {
    if (m.status !== "active" || !m.commerceProductId) return false;
    const product = productById.get(m.commerceProductId);
    return product?.grantsEntitlementKey === CREATOR_ACCESS;
  });

  if (founderPurchase) {
    const already = await hasEntitlement(clerkUserId, FOUNDER_ACCESS);
    if (!already) {
      await grantEntitlement({
        clerkUserId,
        entitlementKey: FOUNDER_ACCESS,
        sourceType: "purchase",
        sourceId: founderPurchase.id,
        sourceProvider: founderPurchase.provider,
        actorType: options.actorType,
        actorId: options.actorId,
        reason: `recompute: ${options.reason}`,
      });
    }
  }

  if (creatorMembership) {
    const already = await hasEntitlement(clerkUserId, CREATOR_ACCESS);
    if (!already) {
      await grantEntitlement({
        clerkUserId,
        entitlementKey: CREATOR_ACCESS,
        sourceType: "membership",
        sourceId: creatorMembership.id,
        sourceProvider: creatorMembership.provider,
        endsAt: creatorMembership.endsAt,
        actorType: options.actorType,
        actorId: options.actorId,
        reason: `recompute: ${options.reason}`,
      });
    }
  } else {
    // A recurring entitlement with no active membership behind it lapses.
    // Access is retained through the PROVIDER's paid-through period: the
    // membership row's current ends_at is the truth, so the entitlement's
    // ends_at is synced to it first (a deactivation can shorten the
    // period that was recorded at grant time), then expired when past.
    const [creatorRow] = await db
      .select()
      .from(entitlements)
      .where(
        and(
          eq(entitlements.clerkUserId, clerkUserId),
          eq(entitlements.entitlementKey, CREATOR_ACCESS),
          eq(entitlements.status, "active"),
          eq(entitlements.sourceType, "membership"),
        ),
      )
      .limit(1);
    if (creatorRow) {
      const backing = memberships
        .filter(
          (m) =>
            m.commerceProductId &&
            productById.get(m.commerceProductId)?.grantsEntitlementKey === CREATOR_ACCESS,
        )
        .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))[0];
      const effectiveEnd = backing?.endsAt ?? creatorRow.endsAt;
      if (!effectiveEnd || effectiveEnd.getTime() < Date.now()) {
        await revokeEntitlement({
          clerkUserId,
          entitlementKey: CREATOR_ACCESS,
          status: "expired",
          actorType: options.actorType,
          actorId: options.actorId,
          reason: `recompute: no active membership backs this entitlement (${options.reason})`,
        });
      } else if (
        creatorRow.endsAt === null ||
        creatorRow.endsAt.getTime() !== effectiveEnd.getTime()
      ) {
        await db
          .update(entitlements)
          .set({ endsAt: effectiveEnd, updatedAt: new Date() })
          .where(eq(entitlements.id, creatorRow.id));
      }
    }
  }

  return {
    founderActive: await hasEntitlement(clerkUserId, FOUNDER_ACCESS),
    creatorActive: await hasEntitlement(clerkUserId, CREATOR_ACCESS),
  };
}

function summarize(row: EntitlementRow): EntitlementSummary {
  return {
    entitlementKey: row.entitlementKey,
    status: row.status,
    sourceType: row.sourceType,
    grantedAt: row.grantedAt,
    revokedAt: row.revokedAt,
    revocationReason: row.revocationReason,
    endsAt: row.endsAt,
  };
}

/**
 * The data-driven entitlement catalog, seeded idempotently. Only
 * founder_access is active; the future keys exist as INACTIVE rows so
 * their arrival is a data change, not a schema or code change. The
 * founder AI allowance comes from configuration
 * (FOUNDER_MONTHLY_AI_ALLOWANCE) — no number is invented here, and there
 * is deliberately no way to express "unlimited".
 */
export async function seedEntitlementDefinitions(executor?: DbExecutor): Promise<void> {
  const db = executor ?? getDb();
  const founderAllowance = getCommerceEnv().FOUNDER_MONTHLY_AI_ALLOWANCE ?? 0;

  const definitions = [
    {
      entitlementKey: FOUNDER_ACCESS,
      name: "Founder",
      description:
        "PageTurner AI Founder Bundle — full access to the guided journey, purchased once.",
      defaultAiAllowance: founderAllowance,
      isActive: 1,
    },
    {
      entitlementKey: CREATOR_ACCESS,
      name: "Creator (future)",
      description: "Reserved for the future recurring plan. Not for sale.",
      defaultAiAllowance: 0,
      isActive: 0,
    },
    {
      entitlementKey: LEGACY_ACCESS,
      name: "Legacy",
      description: "Internal/test accounts migrated by explicit script before commerce.",
      defaultAiAllowance: 0,
      isActive: 0,
    },
  ];

  for (const definition of definitions) {
    await db
      .insert(entitlementDefinitions)
      .values(definition)
      .onConflictDoUpdate({
        target: entitlementDefinitions.entitlementKey,
        set: {
          name: definition.name,
          description: definition.description,
          // Allowance and activation follow configuration on re-seed.
          defaultAiAllowance: definition.defaultAiAllowance,
          isActive: definition.isActive,
          updatedAt: new Date(),
        },
      });
  }
}

/** Look up a definition row (allowance, flags) for an entitlement key. */
export async function getEntitlementDefinition(entitlementKey: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(entitlementDefinitions)
    .where(eq(entitlementDefinitions.entitlementKey, entitlementKey))
    .limit(1);
  return row ?? null;
}
