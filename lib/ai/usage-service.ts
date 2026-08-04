import "server-only";
import { and, eq, gte, ne, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { aiGenerations, aiUsagePeriods, userAccess } from "@/db/schema";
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

/**
 * The monthly limit that applies to a user: their per-user override from
 * user_access when set, otherwise the configured default. A per-user value
 * of 0 means "no override" rather than "no access" — entitlement gating is
 * a payments concern that arrives with Stripe in a later phase.
 */
export async function resolveMonthlyLimit(userId: string): Promise<number> {
  const db = getDb();
  const [access] = await db
    .select({ aiMonthlyLimit: userAccess.aiMonthlyLimit })
    .from(userAccess)
    .where(eq(userAccess.userId, userId))
    .limit(1);

  const override = access?.aiMonthlyLimit ?? 0;
  return override > 0 ? override : getAiEnv().AI_MONTHLY_DEFAULT_LIMIT;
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
