import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  manuscriptFindings,
  manuscriptReviewRuns,
  manuscripts,
  type ManuscriptFinding,
} from "@/db/schema";
import type { CheckFinding } from "./deterministic-checks";

/**
 * Findings persistence and lifecycle.
 *
 * A finding is a note, not an edit. Nothing here writes to a chapter —
 * accepting a suggestion happens through the ordinary chapter save with
 * its version check, so AI and deterministic output alike reach the
 * manuscript only after the author has seen it.
 *
 * The lifecycle is deliberately small: open → (accepted | edited |
 * resolved | dismissed). "Accepted" and "edited" record *how* it was
 * dealt with; both mean the author acted. "Dismissed" means they decided
 * it was not a problem, which for a book full of deliberate repetition is
 * a completely normal outcome.
 */

export type FindingStatus = "open" | "accepted" | "edited" | "resolved" | "dismissed";

export interface FindingFilters {
  status?: FindingStatus[];
  severity?: string[];
  chapterId?: string | null;
  detectionMethod?: "deterministic" | "ai" | "user";
  limit?: number;
  offset?: number;
}

/** Worst first, so the list opens on what matters. */
const SEVERITY_ORDER = sql`case
  when ${manuscriptFindings.severity} = 'blocking' then 0
  when ${manuscriptFindings.severity} = 'high' then 1
  when ${manuscriptFindings.severity} = 'medium' then 2
  when ${manuscriptFindings.severity} = 'low' then 3
  else 4 end`;

export async function listFindings(
  manuscriptId: string,
  userId: string,
  filters: FindingFilters = {},
): Promise<ManuscriptFinding[]> {
  const db = getDb();
  const conditions = [
    eq(manuscriptFindings.manuscriptId, manuscriptId),
    eq(manuscriptFindings.userId, userId),
  ];
  if (filters.status?.length) {
    conditions.push(inArray(manuscriptFindings.status, filters.status as never[]));
  }
  if (filters.severity?.length) {
    conditions.push(inArray(manuscriptFindings.severity, filters.severity as never[]));
  }
  if (filters.chapterId) {
    conditions.push(eq(manuscriptFindings.chapterId, filters.chapterId));
  }
  if (filters.detectionMethod) {
    conditions.push(eq(manuscriptFindings.detectionMethod, filters.detectionMethod));
  }

  return (
    db
      .select()
      .from(manuscriptFindings)
      .where(and(...conditions))
      .orderBy(SEVERITY_ORDER, desc(manuscriptFindings.createdAt))
      // Paginated: a long book's first review can produce hundreds, and
      // rendering all of them is how a review page becomes unusable.
      .limit(filters.limit ?? 50)
      .offset(filters.offset ?? 0)
  );
}

export async function countFindings(
  manuscriptId: string,
  userId: string,
): Promise<{ open: number; blocking: number; total: number }> {
  const db = getDb();
  const [row] = await db
    .select({
      open: sql<number>`count(*) filter (where ${manuscriptFindings.status} = 'open')`.mapWith(
        Number,
      ),
      blocking:
        sql<number>`count(*) filter (where ${manuscriptFindings.status} = 'open' and ${manuscriptFindings.severity} = 'blocking')`.mapWith(
          Number,
        ),
      total: sql<number>`count(*)`.mapWith(Number),
    })
    .from(manuscriptFindings)
    .where(
      and(
        eq(manuscriptFindings.manuscriptId, manuscriptId),
        eq(manuscriptFindings.userId, userId),
      ),
    );
  return row ?? { open: 0, blocking: 0, total: 0 };
}

export async function findOwnedFinding(
  findingId: string,
  userId: string,
): Promise<ManuscriptFinding | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(manuscriptFindings)
    .where(and(eq(manuscriptFindings.id, findingId), eq(manuscriptFindings.userId, userId)))
    .limit(1);
  return row ?? null;
}

/**
 * Replace this manuscript's deterministic findings with a fresh set.
 *
 * Deterministic checks are a pure function of the current manuscript, so
 * re-running them supersedes the previous results entirely — keeping the
 * old ones would show the author problems they already fixed.
 *
 * Findings the author already *dismissed* survive, so a check they
 * deliberately overruled does not reappear on every run. That is the
 * difference between a tool that learns and one that nags.
 */
export async function replaceDeterministicFindings(
  manuscriptId: string,
  projectId: string,
  userId: string,
  findings: CheckFinding[],
): Promise<number> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const dismissed = await tx
      .select({
        findingType: manuscriptFindings.findingType,
        originalText: manuscriptFindings.originalText,
        chapterId: manuscriptFindings.chapterId,
      })
      .from(manuscriptFindings)
      .where(
        and(
          eq(manuscriptFindings.manuscriptId, manuscriptId),
          eq(manuscriptFindings.userId, userId),
          eq(manuscriptFindings.detectionMethod, "deterministic"),
          eq(manuscriptFindings.status, "dismissed"),
        ),
      );

    const dismissedKeys = new Set(
      dismissed.map((d) => `${d.findingType}|${d.chapterId ?? ""}|${d.originalText ?? ""}`),
    );

    // Clear everything except the dismissals we are preserving.
    await tx
      .delete(manuscriptFindings)
      .where(
        and(
          eq(manuscriptFindings.manuscriptId, manuscriptId),
          eq(manuscriptFindings.userId, userId),
          eq(manuscriptFindings.detectionMethod, "deterministic"),
          sql`${manuscriptFindings.status} <> 'dismissed'`,
        ),
      );

    const fresh = findings.filter(
      (finding) =>
        !dismissedKeys.has(
          `${finding.findingType}|${finding.sourceId ?? ""}|${finding.originalText ?? ""}`,
        ),
    );

    if (fresh.length > 0) {
      await tx.insert(manuscriptFindings).values(
        fresh.map((finding) => ({
          manuscriptId,
          projectId,
          userId,
          chapterId: finding.sourceId,
          findingType: finding.findingType as never,
          severity: finding.severity as never,
          title: finding.title,
          description: finding.description,
          originalText: finding.originalText,
          suggestedText: finding.suggestedText,
          locationReference: finding.locationReference,
          status: "open" as const,
          detectionMethod: "deterministic" as const,
          // Certain rather than inferred: a rule matched.
          confidence: 100,
          requiresAuthorJudgment: finding.requiresAuthorJudgment ? 1 : 0,
        })),
      );
    }

    await refreshCount(tx, manuscriptId, userId);
    return fresh.length;
  });
}

/**
 * Store findings from an AI review run.
 *
 * Appended rather than replacing: two different review types produce
 * different observations about the same manuscript, and a tone review
 * should not wipe out yesterday's developmental findings.
 */
export async function saveAiFindings(
  manuscriptId: string,
  projectId: string,
  userId: string,
  runId: string,
  generationId: string | null,
  findings: {
    findingType: string;
    severity: string;
    title: string;
    description: string;
    originalText: string | null;
    suggestedText: string | null;
    locationReference: string | null;
    chapterId: string | null;
    confidence: number;
    requiresAuthorJudgment: boolean;
  }[],
): Promise<number> {
  if (findings.length === 0) return 0;
  const db = getDb();

  await db.insert(manuscriptFindings).values(
    findings.map((finding) => ({
      manuscriptId,
      projectId,
      userId,
      chapterId: finding.chapterId,
      generationId,
      findingType: finding.findingType as never,
      severity: finding.severity as never,
      title: finding.title,
      description: finding.description,
      originalText: finding.originalText,
      suggestedText: finding.suggestedText,
      locationReference: finding.locationReference,
      status: "open" as const,
      detectionMethod: "ai" as const,
      confidence: Math.round(finding.confidence),
      requiresAuthorJudgment: finding.requiresAuthorJudgment ? 1 : 0,
    })),
  );

  await db
    .update(manuscriptReviewRuns)
    .set({ findingCount: findings.length })
    .where(and(eq(manuscriptReviewRuns.id, runId), eq(manuscriptReviewRuns.userId, userId)));

  await refreshCount(db, manuscriptId, userId);
  return findings.length;
}

export type FindingUpdateOutcome = "not-found" | "updated";

/** Move a finding through its lifecycle. */
export async function setFindingStatus(
  findingId: string,
  userId: string,
  status: FindingStatus,
): Promise<FindingUpdateOutcome> {
  const db = getDb();
  const now = new Date();

  const updated = await db
    .update(manuscriptFindings)
    .set({
      status,
      resolvedAt:
        status === "resolved" || status === "accepted" || status === "edited" ? now : null,
      dismissedAt: status === "dismissed" ? now : null,
      updatedAt: now,
    })
    .where(and(eq(manuscriptFindings.id, findingId), eq(manuscriptFindings.userId, userId)))
    .returning({ manuscriptId: manuscriptFindings.manuscriptId });

  if (updated.length === 0) return "not-found";
  await refreshCount(getDb(), updated[0].manuscriptId, userId);
  return "updated";
}

/**
 * Recompute the manuscript's open-finding count.
 *
 * Denormalized for the dashboard, derived from the findings table on
 * every change. Never accepted from a client, and never incremented
 * in place — a count that drifts from its source is worse than no count.
 */
async function refreshCount(
  executor:
    | ReturnType<typeof getDb>
    | Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  manuscriptId: string,
  userId: string,
): Promise<void> {
  await executor
    .update(manuscripts)
    .set({
      unresolvedFindingCount: sql`(
        select count(*) from manuscript_findings
        where manuscript_findings.manuscript_id = ${manuscriptId}
          and manuscript_findings.status = 'open'
      )`,
      updatedAt: new Date(),
    })
    .where(and(eq(manuscripts.id, manuscriptId), eq(manuscripts.userId, userId)));
}

// ---------------------------------------------------------------------------
// Review runs
// ---------------------------------------------------------------------------

export async function startReviewRun(params: {
  manuscriptId: string;
  projectId: string;
  userId: string;
  reviewType: string;
  provider: string;
  promptVersion: string | null;
  chapterScope: string[];
}): Promise<string> {
  const db = getDb();
  const [row] = await db
    .insert(manuscriptReviewRuns)
    .values({
      manuscriptId: params.manuscriptId,
      projectId: params.projectId,
      userId: params.userId,
      reviewType: params.reviewType as never,
      provider: params.provider,
      promptVersion: params.promptVersion,
      // The chapters this run genuinely covers. The UI shows it, so a
      // batched review never overstates what it read.
      chapterScope: params.chapterScope,
      status: "running",
    })
    .returning({ id: manuscriptReviewRuns.id });
  return row.id;
}

export async function completeReviewRun(
  runId: string,
  userId: string,
  outcome: {
    status: "completed" | "partial" | "failed";
    findingCount?: number;
    batchCount?: number;
    errorMessageSafe?: string | null;
  },
): Promise<void> {
  const db = getDb();
  await db
    .update(manuscriptReviewRuns)
    .set({
      status: outcome.status,
      ...(outcome.findingCount !== undefined ? { findingCount: outcome.findingCount } : {}),
      ...(outcome.batchCount !== undefined ? { batchCount: outcome.batchCount } : {}),
      errorMessageSafe: outcome.errorMessageSafe ?? null,
      completedAt: new Date(),
    })
    .where(and(eq(manuscriptReviewRuns.id, runId), eq(manuscriptReviewRuns.userId, userId)));
}

export async function listReviewRuns(manuscriptId: string, userId: string, limit = 20) {
  const db = getDb();
  return db
    .select()
    .from(manuscriptReviewRuns)
    .where(
      and(
        eq(manuscriptReviewRuns.manuscriptId, manuscriptId),
        eq(manuscriptReviewRuns.userId, userId),
      ),
    )
    .orderBy(desc(manuscriptReviewRuns.createdAt))
    .limit(limit);
}
