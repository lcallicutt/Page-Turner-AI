import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  backMatterItems,
  exportJobs,
  formatProfiles,
  frontMatterItems,
  manuscriptFindings,
  manuscriptReviewRuns,
  manuscripts,
} from "@/db/schema";
import type { EditingProgressState } from "@/lib/planning/progress";

/**
 * Derive the editing stage's progress from stored rows.
 *
 * Every field is read back from the database on each sync, so the figure
 * reflects what is actually there rather than whatever a client last
 * claimed — the same rule the rest of the progress model follows.
 *
 * The definitions are deliberately strict. "Front matter ready" means a
 * title page *and* a copyright page exist with real content in them, not
 * that a row was created; an enabled but empty page would export as a
 * blank sheet, and crediting it would reward the wrong thing.
 */
export async function calculateEditingState(
  manuscriptId: string,
  projectId: string,
  userId: string,
): Promise<EditingProgressState> {
  const db = getDb();

  const [runs] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(manuscriptReviewRuns)
    .where(
      and(
        eq(manuscriptReviewRuns.manuscriptId, manuscriptId),
        eq(manuscriptReviewRuns.userId, userId),
        eq(manuscriptReviewRuns.status, "completed"),
      ),
    );

  const [findings] = await db
    .select({
      total: sql<number>`count(*)`.mapWith(Number),
      open: sql<number>`count(*) filter (where ${manuscriptFindings.status} = 'open')`.mapWith(
        Number,
      ),
      openBlocking:
        sql<number>`count(*) filter (where ${manuscriptFindings.status} = 'open' and ${manuscriptFindings.severity} = 'blocking')`.mapWith(
          Number,
        ),
    })
    .from(manuscriptFindings)
    .where(
      and(
        eq(manuscriptFindings.manuscriptId, manuscriptId),
        eq(manuscriptFindings.userId, userId),
      ),
    );

  const [front] = await db
    .select({
      titlePage:
        sql<number>`count(*) filter (where ${frontMatterItems.itemType} = 'title-page' and ${frontMatterItems.isEnabled} and length(trim(${frontMatterItems.content})) > 0)`.mapWith(
          Number,
        ),
      copyright:
        sql<number>`count(*) filter (where ${frontMatterItems.itemType} = 'copyright' and ${frontMatterItems.isEnabled} and length(trim(${frontMatterItems.content})) > 0)`.mapWith(
          Number,
        ),
    })
    .from(frontMatterItems)
    .where(
      and(
        eq(frontMatterItems.manuscriptId, manuscriptId),
        eq(frontMatterItems.userId, userId),
      ),
    );

  const [back] = await db
    .select({
      filled:
        sql<number>`count(*) filter (where ${backMatterItems.isEnabled} and length(trim(${backMatterItems.content})) > 0)`.mapWith(
          Number,
        ),
    })
    .from(backMatterItems)
    .where(
      and(eq(backMatterItems.manuscriptId, manuscriptId), eq(backMatterItems.userId, userId)),
    );

  const [profile] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(formatProfiles)
    .where(and(eq(formatProfiles.projectId, projectId), eq(formatProfiles.userId, userId)));

  const [exported] = await db
    .select({
      completed:
        sql<number>`count(*) filter (where ${exportJobs.status} = 'completed' or ${exportJobs.fileDeleted})`.mapWith(
          Number,
        ),
    })
    .from(exportJobs)
    .where(and(eq(exportJobs.manuscriptId, manuscriptId), eq(exportJobs.userId, userId)));

  const [manuscript] = await db
    .select({ formattingStatus: manuscripts.formattingStatus })
    .from(manuscripts)
    .where(and(eq(manuscripts.id, manuscriptId), eq(manuscripts.userId, userId)));

  return {
    reviewRun: (runs?.count ?? 0) > 0,
    // Every finding dealt with, one way or another. A manuscript with no
    // findings at all does not earn this until a review has actually run,
    // which the reviewRun flag above gates.
    findingsReviewed: (runs?.count ?? 0) > 0 && (findings?.open ?? 0) === 0,
    blockingResolved: (runs?.count ?? 0) > 0 && (findings?.openBlocking ?? 0) === 0,
    // Both conventional pages, with content — not merely rows.
    frontMatterReady: (front?.titlePage ?? 0) > 0 && (front?.copyright ?? 0) > 0,
    backMatterReady: (back?.filled ?? 0) > 0,
    formattingConfigured:
      (profile?.count ?? 0) > 0 || manuscript?.formattingStatus === "ready",
    // Previewing is a read, so it is inferred from formatting having been
    // configured rather than tracked separately. A dedicated flag would
    // mean writing to the database on every page view.
    previewed: manuscript?.formattingStatus === "preview_ready" ||
      manuscript?.formattingStatus === "ready",
    // A deleted file still counts: the author did successfully export.
    exportedSuccessfully: (exported?.completed ?? 0) > 0,
  };
}
