import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, type DbExecutor } from "@/lib/db";
import {
  chapterSections,
  chapterVersions,
  manuscriptChapters,
  manuscripts,
  projectActivities,
  projects,
  type ChapterVersion,
  type ManuscriptChapter,
} from "@/db/schema";
import { findCurrentOutline } from "@/lib/db/ai";
import { findManuscript, findOwnedChapter, listManuscriptChapters } from "@/lib/db/manuscript";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import { syncProjectProgress } from "@/lib/db/progress";
import {
  MAX_CHAPTER_CONTENT_LENGTH,
  MAX_SECTION_CONTENT_LENGTH,
  countWords,
  sanitizeRichText,
} from "./rich-text";

/**
 * Manuscript writes.
 *
 * Three invariants hold across everything in this file:
 *
 * 1. **Ownership is a WHERE predicate.** Every statement carries the
 *    owner's user id, so a chapter belonging to someone else is
 *    indistinguishable from one that does not exist.
 * 2. **Content is sanitized and counted server-side.** No caller can store
 *    unsanitized markup or a word count it computed itself, including the
 *    paths that persist AI output.
 * 3. **Nothing overwrites text without snapshotting it first.** Every
 *    replacement writes the previous body to chapter_versions inside the
 *    same transaction, so a generation or an accepted edit is always
 *    recoverable.
 */

type ActivityType =
  | "manuscript_initialized"
  | "chapter_generated"
  | "chapter_section_generated"
  | "chapter_edited"
  | "chapter_ai_edit_applied"
  | "chapter_restored"
  | "chapter_approved"
  | "chapter_reopened"
  | "writing_profile_updated"
  | "source_added"
  | "manuscript_reviewed"
  | "finding_resolved"
  | "finding_dismissed"
  | "global_replacement_applied"
  | "front_matter_updated"
  | "back_matter_updated"
  | "formatting_updated"
  | "manuscript_exported"
  | "export_deleted"
  | "publishing_started"
  | "publishing_format_selected"
  | "publishing_metadata_completed"
  | "description_approved"
  | "keyword_set_selected"
  | "categories_shortlisted"
  | "pricing_plan_selected"
  | "isbn_decision_recorded"
  | "publishing_export_selected"
  | "file_readiness_verified"
  | "checklist_section_completed"
  | "upload_recorded"
  | "preview_reviewed"
  | "proof_ordered"
  | "proof_received"
  | "corrections_recorded"
  | "listing_live"
  | "listing_verified"
  | "author_central_completed"
  | "launch_planning_started"
  | "launch_strategy_selected"
  | "launch_date_set"
  | "launch_timeline_generated"
  | "launch_task_completed"
  | "launch_milestone_completed"
  | "launch_asset_approved"
  | "email_campaign_created"
  | "email_message_approved"
  | "social_campaign_created"
  | "social_post_approved"
  | "cover_reveal_prepared"
  | "launch_team_started"
  | "launch_outreach_prepared"
  | "review_workflow_approved"
  | "launch_started"
  | "launch_day_completed"
  | "launch_results_recorded"
  | "launch_completed"
  | "launch_retrospective_completed"
  | "project_journey_completed";

/**
 * Record a milestone. Descriptions carry titles and counts only — never
 * chapter prose or source material, which would put private manuscript
 * content into a feed that is read on the dashboard.
 */
export async function recordManuscriptActivity(
  projectId: string,
  userId: string,
  activityType: ActivityType,
  description: string,
  metadata?: Record<string, string | number>,
  executor?: DbExecutor,
): Promise<void> {
  const db = executor ?? getDb();
  await db
    .insert(projectActivities)
    .values({ projectId, userId, activityType, description, metadata });
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

export type InitializeOutcome =
  | { kind: "not-found" }
  | { kind: "outline-not-approved" }
  | { kind: "no-outline" }
  | { kind: "already-initialized"; manuscriptId: string; chapterCount: number }
  | { kind: "initialized"; manuscriptId: string; chapterCount: number };

/**
 * Create the writing workspace from the project's approved outline.
 *
 * Guarded on approval on purpose: the outline is the contract the chapters
 * are written against, and seeding from a draft that is still moving would
 * produce chapters whose briefs describe something the author has since
 * changed their mind about.
 *
 * Idempotent. The whole read-decide-write runs in one transaction that
 * locks the project row, so two clicks — or a click racing an outline
 * approval — cannot produce two workspaces or a half-seeded one. The
 * unique constraint on manuscripts.project_id is the backstop underneath.
 */
export async function initializeManuscript(
  projectId: string,
  userId: string,
): Promise<InitializeOutcome> {
  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) return { kind: "not-found" };

  const db = getDb();
  return db.transaction(async (tx): Promise<InitializeOutcome> => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .limit(1)
      .for("update");
    if (!project) return { kind: "not-found" };

    const existing = await findManuscript(projectId, userId, tx);
    if (existing) {
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(manuscriptChapters)
        .where(
          and(
            eq(manuscriptChapters.manuscriptId, existing.id),
            eq(manuscriptChapters.userId, userId),
          ),
        );
      return { kind: "already-initialized", manuscriptId: existing.id, chapterCount: count };
    }

    if (project.outlineStatus !== "approved") return { kind: "outline-not-approved" };

    const outline = await findCurrentOutline(projectId, userId, tx);
    if (!outline || outline.chapters.length === 0) return { kind: "no-outline" };

    const targetWordCount = loaded.plan?.targetWordCount ?? null;
    const [manuscript] = await tx
      .insert(manuscripts)
      .values({
        projectId,
        userId,
        outlineId: outline.outline.id,
        outlineVersion: outline.outline.version,
        status: "drafting",
        targetWordCount,
        initializedAt: new Date(),
      })
      .returning({ id: manuscripts.id });

    // Chapters are seeded empty. The outline supplies structure — title,
    // target length, and the section skeleton — and the author supplies
    // the words, whether by writing or by generating.
    const created = await tx
      .insert(manuscriptChapters)
      .values(
        outline.chapters.map((chapter, index) => ({
          manuscriptId: manuscript.id,
          projectId,
          userId,
          outlineChapterId: chapter.id,
          chapterNumber: index + 1,
          sortOrder: index,
          title: chapter.title,
          content: "",
          wordCount: 0,
          targetWordCount: chapter.estimatedWordCount,
          status: "not-started" as const,
        })),
      )
      .returning({ id: manuscriptChapters.id, sortOrder: manuscriptChapters.sortOrder });

    const bySortOrder = new Map(created.map((row) => [row.sortOrder, row.id]));
    const sectionRows = outline.chapters.flatMap((chapter, index) => {
      const chapterId = bySortOrder.get(index);
      if (!chapterId || !chapter.sections?.length) return [];
      return chapter.sections.map((section, sectionIndex) => ({
        chapterId,
        projectId,
        userId,
        sortOrder: sectionIndex,
        title: section.title,
        summary: section.summary || null,
        content: "",
        wordCount: 0,
        status: "planned" as const,
      }));
    });
    if (sectionRows.length > 0) {
      await tx.insert(chapterSections).values(sectionRows);
    }

    await tx
      .update(projects)
      .set({
        status: "writing",
        aiStage: "chapter-writing",
        updatedAt: new Date(),
      })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    await recordManuscriptActivity(
      projectId,
      userId,
      "manuscript_initialized",
      `Started the manuscript for "${project.title}" from outline v${outline.outline.version}`,
      { chapters: outline.chapters.length, outlineVersion: outline.outline.version },
      tx,
    );

    return {
      kind: "initialized",
      manuscriptId: manuscript.id,
      chapterCount: outline.chapters.length,
    };
  });
}

/**
 * Whether the approved outline has moved on since the workspace was seeded.
 *
 * Reported, never acted on. Re-seeding automatically would delete chapters
 * the author has written; the studio surfaces the drift and lets them
 * decide what to do about it.
 */
export async function detectOutlineDrift(
  projectId: string,
  userId: string,
): Promise<{ drifted: boolean; seededVersion: number | null; currentVersion: number | null }> {
  const manuscript = await findManuscript(projectId, userId);
  const outline = await findCurrentOutline(projectId, userId);
  const seededVersion = manuscript?.outlineVersion ?? null;
  const currentVersion = outline?.outline.version ?? null;
  return {
    drifted:
      seededVersion !== null && currentVersion !== null && seededVersion !== currentVersion,
    seededVersion,
    currentVersion,
  };
}

// ---------------------------------------------------------------------------
// Chapter writes
// ---------------------------------------------------------------------------

export type ChapterWriteSource = "generated" | "section-generated" | "ai-edit" | "edited";

export type SaveChapterOutcome =
  | { kind: "not-found" }
  | { kind: "approved" }
  | { kind: "stale"; currentVersion: number }
  | { kind: "saved"; version: number; wordCount: number };

/**
 * Append a version row holding the text the chapter is *becoming*, and
 * return its number.
 *
 * Version N is the chapter exactly as it stood while `current_version` was
 * N — not the state it replaced. That ordering is the whole point: an
 * author who opens history and restores "v3" gets the text they saw
 * labelled v3, rather than whatever preceded it. It also means the current
 * body always has a row of its own, so comparing "current against v2" is
 * an ordinary comparison of two stored versions.
 *
 * Runs inside the caller's transaction, so the snapshot and the chapter
 * update are atomic — there is no instant in which a body exists with no
 * version recording it.
 */
async function appendChapterVersion(
  tx: DbExecutor,
  chapter: ManuscriptChapter,
  next: { title: string; content: string; wordCount: number },
  source: ChapterWriteSource | "restored",
  options: { generationId?: string | null; restoredFromVersion?: number | null } = {},
): Promise<number> {
  const nextVersion = chapter.currentVersion + 1;
  await tx.insert(chapterVersions).values({
    chapterId: chapter.id,
    projectId: chapter.projectId,
    userId: chapter.userId,
    version: nextVersion,
    source,
    generationId: options.generationId ?? null,
    restoredFromVersion: options.restoredFromVersion ?? null,
    title: next.title,
    content: next.content,
    wordCount: next.wordCount,
  });
  return nextVersion;
}

/**
 * Write a chapter body, snapshotting whatever it replaces.
 *
 * `expectedVersion` is the optimistic-concurrency token. The editor sends
 * the version it loaded; if the chapter has advanced since — another tab
 * saved, a generation landed, an edit was applied — the write is refused
 * and the caller is told the real version rather than having its stale
 * text applied over newer work.
 *
 * The read-decide-write runs inside one transaction that locks the chapter
 * row, so two concurrent saves serialize instead of both reading the same
 * version and both believing they are current.
 */
export async function writeChapterContent(params: {
  chapterId: string;
  userId: string;
  expectedVersion: number | null;
  title?: string;
  content: string;
  source: ChapterWriteSource;
  generationId?: string | null;
  /** Status to move the chapter to; omitted leaves it alone. */
  status?: ManuscriptChapter["status"];
  /** Allow writing to an approved chapter (used by an explicit reopen). */
  allowApproved?: boolean;
}): Promise<SaveChapterOutcome> {
  const db = getDb();
  const outcome = await db.transaction(async (tx): Promise<SaveChapterOutcome> => {
    const [chapter] = await tx
      .select()
      .from(manuscriptChapters)
      .where(
        and(
          eq(manuscriptChapters.id, params.chapterId),
          eq(manuscriptChapters.userId, params.userId),
        ),
      )
      .limit(1)
      .for("update");
    if (!chapter) return { kind: "not-found" };

    // An approved chapter is finished work. Writing to it silently would
    // undo an approval the author made deliberately, so it takes an
    // explicit reopen instead.
    if (chapter.status === "approved" && !params.allowApproved) {
      return { kind: "approved" };
    }

    if (params.expectedVersion !== null && params.expectedVersion !== chapter.currentVersion) {
      return { kind: "stale", currentVersion: chapter.currentVersion };
    }

    // Sanitized and counted here, at the single write path — not by the
    // caller, and never from a value the client supplied.
    const content = sanitizeRichText(params.content, MAX_CHAPTER_CONTENT_LENGTH);
    const wordCount = countWords(content);
    const title = params.title?.trim() || chapter.title;

    const nextVersion = await appendChapterVersion(
      tx,
      chapter,
      { title, content, wordCount },
      params.source,
      { generationId: params.generationId },
    );

    await tx
      .update(manuscriptChapters)
      .set({
        title,
        content,
        wordCount,
        currentVersion: nextVersion,
        ...(params.status ? { status: params.status } : {}),
        ...(params.source === "generated" || params.source === "section-generated"
          ? { lastGeneratedAt: new Date() }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(manuscriptChapters.id, params.chapterId),
          eq(manuscriptChapters.userId, params.userId),
        ),
      );

    return { kind: "saved", version: nextVersion, wordCount };
  });

  return outcome;
}

export type RestoreChapterOutcome =
  | { kind: "not-found" }
  | { kind: "missing" }
  | { kind: "approved" }
  | { kind: "restored"; version: number; wordCount: number };

/**
 * Bring an earlier version's text back as the chapter's current body.
 *
 * Restoring appends rather than rewinds: the text being replaced is
 * snapshotted first, so an author who restores by mistake can restore
 * their way back out of it. History stays linear and nothing is ever lost.
 */
export async function restoreChapterVersion(
  chapterId: string,
  userId: string,
  version: number,
): Promise<RestoreChapterOutcome> {
  const db = getDb();
  return db.transaction(async (tx): Promise<RestoreChapterOutcome> => {
    const [chapter] = await tx
      .select()
      .from(manuscriptChapters)
      .where(and(eq(manuscriptChapters.id, chapterId), eq(manuscriptChapters.userId, userId)))
      .limit(1)
      .for("update");
    if (!chapter) return { kind: "not-found" };
    if (chapter.status === "approved") return { kind: "approved" };

    const [target] = await tx
      .select()
      .from(chapterVersions)
      .where(
        and(
          eq(chapterVersions.chapterId, chapterId),
          eq(chapterVersions.userId, userId),
          eq(chapterVersions.version, version),
        ),
      )
      .limit(1);
    if (!target) return { kind: "missing" };

    // Re-sanitized and re-counted rather than trusted: a stored version is
    // our own output, but running it through the same path keeps a single
    // definition of what a valid body and an accurate count are.
    const content = sanitizeRichText(target.content, MAX_CHAPTER_CONTENT_LENGTH);
    const wordCount = countWords(content);

    const nextVersion = await appendChapterVersion(
      tx,
      chapter,
      { title: target.title, content, wordCount },
      "restored",
      { restoredFromVersion: version },
    );

    await tx
      .update(manuscriptChapters)
      .set({
        title: target.title,
        content,
        wordCount,
        currentVersion: nextVersion,
        status: wordCount > 0 ? "drafted" : "not-started",
        updatedAt: new Date(),
      })
      .where(and(eq(manuscriptChapters.id, chapterId), eq(manuscriptChapters.userId, userId)));

    return { kind: "restored", version: nextVersion, wordCount };
  });
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

/** Write a section body, sanitizing and counting server-side. */
export async function writeSectionContent(params: {
  sectionId: string;
  userId: string;
  title?: string;
  summary?: string | null;
  content: string;
  generationId?: string | null;
  executor?: DbExecutor;
}): Promise<{ wordCount: number } | null> {
  const db = params.executor ?? getDb();
  const content = sanitizeRichText(params.content, MAX_SECTION_CONTENT_LENGTH);
  const wordCount = countWords(content);

  const updated = await db
    .update(chapterSections)
    .set({
      ...(params.title !== undefined ? { title: params.title } : {}),
      ...(params.summary !== undefined ? { summary: params.summary } : {}),
      content,
      wordCount,
      status: wordCount > 0 ? "drafted" : "planned",
      ...(params.generationId ? { generationId: params.generationId } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(eq(chapterSections.id, params.sectionId), eq(chapterSections.userId, params.userId)),
    )
    .returning({ id: chapterSections.id });

  return updated.length > 0 ? { wordCount } : null;
}

/**
 * Assemble a chapter body from its drafted sections.
 *
 * Section text is authored piece by piece but exported as one chapter, so
 * composition is explicit: each section contributes a heading and its
 * prose, in order. Empty sections are skipped rather than leaving a
 * heading with nothing under it.
 */
export function composeChapterFromSections(
  sections: { title: string; content: string }[],
): string {
  const parts = sections
    .filter((section) => countWords(section.content) > 0)
    .map((section) => `<h3>${escapeHeading(section.title)}</h3>${section.content}`);
  return sanitizeRichText(parts.join(""), MAX_CHAPTER_CONTENT_LENGTH);
}

function escapeHeading(title: string): string {
  return title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ---------------------------------------------------------------------------
// Status transitions
// ---------------------------------------------------------------------------

export type ApprovalOutcome =
  | { kind: "not-found" }
  | { kind: "empty" }
  | { kind: "approved"; approvedAt: Date }
  | { kind: "reopened" };

/**
 * Approve a chapter, or reopen an approved one.
 *
 * Approval is guarded on the chapter actually having content: approving an
 * empty chapter would count toward the project's progress and toward the
 * "manuscript complete" milestone while contributing nothing to the book.
 */
export async function setChapterApproval(
  chapterId: string,
  userId: string,
  approved: boolean,
): Promise<ApprovalOutcome> {
  const db = getDb();
  return db.transaction(async (tx): Promise<ApprovalOutcome> => {
    const [chapter] = await tx
      .select()
      .from(manuscriptChapters)
      .where(and(eq(manuscriptChapters.id, chapterId), eq(manuscriptChapters.userId, userId)))
      .limit(1)
      .for("update");
    if (!chapter) return { kind: "not-found" };

    if (approved && chapter.wordCount === 0) return { kind: "empty" };

    const approvedAt = approved ? new Date() : null;
    await tx
      .update(manuscriptChapters)
      .set({
        status: approved ? "approved" : "drafted",
        approvedAt,
        updatedAt: new Date(),
      })
      .where(and(eq(manuscriptChapters.id, chapterId), eq(manuscriptChapters.userId, userId)));

    return approved ? { kind: "approved", approvedAt: approvedAt! } : { kind: "reopened" };
  });
}

/**
 * Bring the manuscript's own status in line with its chapters, and record
 * "manuscript complete" on the project once every chapter is approved.
 *
 * Derived, never set directly: the status is a summary of the chapter rows
 * and recomputing it is always safe.
 */
export async function syncManuscriptStatus(projectId: string, userId: string): Promise<void> {
  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) return;

  const chapters = await listManuscriptChapters(projectId, userId);
  const total = chapters.length;
  const approved = chapters.filter((c) => c.status === "approved").length;
  const drafted = chapters.filter((c) =>
    ["drafted", "in-review", "approved"].includes(c.status),
  ).length;

  const status =
    total === 0
      ? "not-started"
      : approved === total
        ? "complete"
        : drafted === total
          ? "in-review"
          : "drafting";

  const db = getDb();
  await db
    .update(manuscripts)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(manuscripts.id, manuscript.id), eq(manuscripts.userId, userId)));

  if (status === "complete" && total > 0) {
    await db
      .update(projects)
      .set({ aiStage: "manuscript-complete", updatedAt: new Date() })
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.userId, userId),
          // Only ever advances. A reopened chapter drops the manuscript
          // status back, but the project's furthest-reached stage is a
          // high-water mark, exactly as it is for the earlier stages.
          eq(projects.aiStage, "chapter-writing"),
        ),
      );
  }

  await syncProjectProgress(projectId, userId);
}

/** Re-read a chapter after a write, for callers that need the fresh row. */
export async function reloadChapter(
  chapterId: string,
  userId: string,
): Promise<ManuscriptChapter | null> {
  return findOwnedChapter(chapterId, userId);
}

export type { ChapterVersion };
