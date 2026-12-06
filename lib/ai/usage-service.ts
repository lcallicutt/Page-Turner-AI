import "server-only";
import { and, eq, gte, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  aiCreditLedger,
  aiGenerations,
  aiUsagePeriods,
  entitlementDefinitions,
  entitlements,
  userAccess,
  users,
} from "@/db/schema";
import { getAiEnv } from "@/lib/env";
import { AiError } from "./errors";
import { generationWeight, type GenerationWeight } from "./types";

/**
 * Monthly AI usage accounting.
 *
 * Model: one ai_usage_periods row per user per calendar month (UTC),
 * created lazily. A generation *reserves* a slot with a guarded atomic
 * increment before the provider is called — two concurrent requests can
 * never take the same last slot — and *releases* it if the provider fails,
 * so authors are only charged for generations that actually produced
 * something.
 */

export interface UsageSummary {
  limit: number;
  used: number;
  remaining: number;
  /** ISO date (yyyy-mm-dd) of the first day of the current period. */
  periodStart: string;
}

/** First day of the current calendar month, UTC, as a date-column string. */
export function currentPeriodStart(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

/** Where a user's base monthly allowance came from, for the account UI. */
export interface AllowanceBreakdown {
  /** The base monthly allowance before extra credits. */
  base: number;
  baseSource: "user-override" | "entitlement" | "default";
  /** Which entitlement supplied the base, when baseSource is "entitlement". */
  entitlementKey: string | null;
  /** Net non-expired extra credits from the additive ledger. */
  extraCredits: number;
  /** base + extraCredits — what reserveUsageSlot enforces. */
  effectiveLimit: number;
}

/**
 * The monthly limit that applies to a user, resolved in precedence order:
 *
 * 1. Per-user override in user_access (admin-set; 0 means "no override").
 * 2. The largest `default_ai_allowance` among the user's ACTIVE
 *    entitlements' definitions (Phase 8: founder_access carries the
 *    configured FOUNDER_MONTHLY_AI_ALLOWANCE). Zero allowances rank
 *    below the default — an entitlement never REDUCES access.
 * 3. The environment default (AI_MONTHLY_DEFAULT_LIMIT).
 *
 * Plus, additively: the net of non-expired ai_credit_ledger deltas
 * (future credit-pack purchases, admin adjustments). Credits add to the
 * month's capacity; they never replace the base. There is no unlimited
 * representation anywhere in this computation.
 */
export async function resolveAllowanceBreakdown(userId: string): Promise<AllowanceBreakdown> {
  const db = getDb();
  const [access] = await db
    .select({ aiMonthlyLimit: userAccess.aiMonthlyLimit })
    .from(userAccess)
    .where(eq(userAccess.userId, userId))
    .limit(1);

  const [user] = await db
    .select({ clerkUserId: users.clerkUserId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  let entitlementAllowance = 0;
  let entitlementKey: string | null = null;
  let extraCredits = 0;

  if (user?.clerkUserId) {
    const rows = await db
      .select({
        entitlementKey: entitlements.entitlementKey,
        allowance: entitlementDefinitions.defaultAiAllowance,
      })
      .from(entitlements)
      .innerJoin(
        entitlementDefinitions,
        eq(entitlements.entitlementKey, entitlementDefinitions.entitlementKey),
      )
      .where(
        and(eq(entitlements.clerkUserId, user.clerkUserId), eq(entitlements.status, "active")),
      );
    for (const row of rows) {
      if (row.allowance > entitlementAllowance) {
        entitlementAllowance = row.allowance;
        entitlementKey = row.entitlementKey;
      }
    }

    const [credit] = await db
      .select({
        total: sql<number>`coalesce(sum(${aiCreditLedger.creditDelta}), 0)`.mapWith(Number),
      })
      .from(aiCreditLedger)
      .where(
        and(
          eq(aiCreditLedger.clerkUserId, user.clerkUserId),
          or(isNull(aiCreditLedger.expiresAt), gte(aiCreditLedger.expiresAt, new Date())),
        ),
      );
    extraCredits = Math.max(credit?.total ?? 0, 0);
  }

  const override = access?.aiMonthlyLimit ?? 0;
  let base: number;
  let baseSource: AllowanceBreakdown["baseSource"];
  if (override > 0) {
    base = override;
    baseSource = "user-override";
  } else if (entitlementAllowance > 0) {
    base = entitlementAllowance;
    baseSource = "entitlement";
  } else {
    base = getAiEnv().AI_MONTHLY_DEFAULT_LIMIT;
    baseSource = "default";
    entitlementKey = null;
  }

  return {
    base,
    baseSource,
    entitlementKey: baseSource === "entitlement" ? entitlementKey : null,
    extraCredits,
    effectiveLimit: base + extraCredits,
  };
}

export async function resolveMonthlyLimit(userId: string): Promise<number> {
  const breakdown = await resolveAllowanceBreakdown(userId);
  return breakdown.effectiveLimit;
}

/** Current-month usage for the account page and pre-flight UI checks. */
export async function getUsageSummary(userId: string): Promise<UsageSummary> {
  const db = getDb();
  const periodStart = currentPeriodStart();
  const limit = await resolveMonthlyLimit(userId);

  const [period] = await db
    .select({ requestCount: aiUsagePeriods.requestCount })
    .from(aiUsagePeriods)
    .where(and(eq(aiUsagePeriods.userId, userId), eq(aiUsagePeriods.periodStart, periodStart)))
    .limit(1);

  const used = period?.requestCount ?? 0;
  return { limit, used, remaining: Math.max(limit - used, 0), periodStart };
}

/**
 * Reserve one generation slot for this month, or throw AiError("usage-limit").
 *
 * The increment is guarded (`request_count < limit`) inside a single UPDATE,
 * so the check and the increment are one atomic statement — concurrent
 * requests cannot both claim the final slot.
 */
export async function reserveUsageSlot(userId: string): Promise<{ periodStart: string }> {
  const db = getDb();
  const periodStart = currentPeriodStart();
  const limit = await resolveMonthlyLimit(userId);

  // Ensure this month's row exists; harmless no-op when it already does.
  await db
    .insert(aiUsagePeriods)
    .values({ userId, periodStart, requestCount: 0, limitAtPeriodStart: limit })
    .onConflictDoNothing();

  const updated = await db
    .update(aiUsagePeriods)
    .set({
      requestCount: sql`${aiUsagePeriods.requestCount} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(aiUsagePeriods.userId, userId),
        eq(aiUsagePeriods.periodStart, periodStart),
        sql`${aiUsagePeriods.requestCount} < ${limit}`,
      ),
    )
    .returning({ requestCount: aiUsagePeriods.requestCount });

  if (updated.length === 0) {
    throw new AiError("usage-limit", "Monthly AI usage limit reached");
  }
  return { periodStart };
}

/**
 * Return a reserved slot after a failed generation. Floored at zero;
 * best-effort — an error here must not mask the original failure.
 */
export async function releaseUsageSlot(userId: string, periodStart: string): Promise<void> {
  try {
    const db = getDb();
    await db
      .update(aiUsagePeriods)
      .set({
        requestCount: sql`greatest(${aiUsagePeriods.requestCount} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(aiUsagePeriods.userId, userId), eq(aiUsagePeriods.periodStart, periodStart)),
      );
  } catch (error) {
    console.error(
      `[ai-usage] Failed to release usage slot: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
  }
}

/** Usage history rows for the account page, newest month first. */
export async function listUsagePeriods(userId: string, limit = 12) {
  const db = getDb();
  return db
    .select({
      periodStart: aiUsagePeriods.periodStart,
      requestCount: aiUsagePeriods.requestCount,
      limitAtPeriodStart: aiUsagePeriods.limitAtPeriodStart,
    })
    .from(aiUsagePeriods)
    .where(eq(aiUsagePeriods.userId, userId))
    .orderBy(sql`${aiUsagePeriods.periodStart} desc`)
    .limit(limit);
}

/**
 * This month's requests, grouped by how much work each kind represents.
 *
 * Eighteen generation kinds is more than an author wants to read. What
 * they actually want to know is where their allowance went: whole
 * chapters, individual sections, or small edits. The grouping is derived
 * from stored audit rows — a browser never reports its own totals.
 *
 * Only successful and in-flight requests are counted. A generation that
 * failed had its slot refunded, so including it would show usage the
 * author was not charged for.
 */
export async function getUsageBreakdown(
  userId: string,
  periodStart: string = currentPeriodStart(),
): Promise<Record<GenerationWeight, number>> {
  const db = getDb();
  const rows = await db
    .select({ kind: aiGenerations.kind, count: sql<number>`count(*)`.mapWith(Number) })
    .from(aiGenerations)
    .where(
      and(
        eq(aiGenerations.userId, userId),
        ne(aiGenerations.status, "failed"),
        gte(aiGenerations.createdAt, new Date(`${periodStart}T00:00:00Z`)),
      ),
    )
    .groupBy(aiGenerations.kind);

  const breakdown: Record<GenerationWeight, number> = {
    chapter: 0,
    section: 0,
    "small-edit": 0,
    planning: 0,
    review: 0,
    publishing: 0,
    launch: 0,
  };
  for (const row of rows) {
    breakdown[generationWeight(row.kind)] += row.count;
  }
  return breakdown;
}
