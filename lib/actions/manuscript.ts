"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  chapterBriefs,
  chapterSections,
  chapterSourceLinks,
  manuscriptChapters,
  projectSources,
  writingProfiles,
} from "@/db/schema";
import { getCurrentUserId } from "@/lib/auth/current-user";
import {
  findChapterWithContext,
  findManuscript,
  findOwnedChapter,
  findOwnedSource,
  listChapterSections,
} from "@/lib/db/manuscript";
import { findOwnedProject } from "@/lib/db/projects";
import { syncProjectProgress } from "@/lib/db/progress";
import {
  composeChapterFromSections,
  initializeManuscript,
  recordManuscriptActivity,
  restoreChapterVersion,
  setChapterApproval,
  syncManuscriptStatus,
  writeChapterContent,
  writeSectionContent,
} from "@/lib/manuscript/service";
import {
  approveChapterSchema,
  chapterBriefSchema,
  chapterStatusSchema,
  createSectionSchema,
  deleteSectionSchema,
  deleteSourceSchema,
  initializeManuscriptSchema,
  linkSourceSchema,
  restoreChapterVersionSchema,
  saveChapterSchema,
  saveSectionSchema,
  sourceSchema,
  unlinkSourceSchema,
  updateSourceSchema,
  writingProfileSchema,
  MANUSCRIPT_LIMITS,
} from "@/lib/validations/manuscript";
import {
  failure,
  fromZodError,
  logSafely,
  success,
  GENERIC_ERROR,
  NOT_FOUND_ERROR,
  type ActionResult,
} from "./action-result";

/**
 * Server actions for the chapter writing studio.
 *
 * Every action begins the same way: derive the user from the session (not
 * from the payload), validate the input, then perform a write whose WHERE
 * clause carries that user id. A caller that names someone else's chapter
 * gets the same not-found reply as one that names a chapter that was never
 * created — the response never reveals which.
 *
 * Generation lives in the route handlers under /api/projects/[projectId]/
 * ai/chapters; this module carries the author's own edits and decisions.
 */

const CHAPTER_NOT_FOUND = "That chapter could not be found.";
const SOURCE_NOT_FOUND = "That source could not be found.";

/** Paths that show chapter state and must refresh after a write. */
function revalidateChapter(projectId: string, chapterId: string): void {
  revalidatePath(`/dashboard/projects/${projectId}/manuscript`);
  revalidatePath(`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}`);
}

// ---------------------------------------------------------------------------
// Manuscript
// ---------------------------------------------------------------------------

export async function initializeManuscriptAction(
  input: unknown,
): Promise<ActionResult<{ chapterCount: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = initializeManuscriptSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const outcome = await initializeManuscript(parsed.data.projectId, userId);
    switch (outcome.kind) {
      case "not-found":
        return failure(NOT_FOUND_ERROR);
      case "outline-not-approved":
        return failure("Approve your outline before starting the manuscript.");
      case "no-outline":
        return failure("Your outline has no chapters yet.");
      case "already-initialized":
      case "initialized": {
        await syncProjectProgress(parsed.data.projectId, userId);
        revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript`);
        revalidatePath(`/dashboard/projects/${parsed.data.projectId}`);
        return success({ chapterCount: outcome.chapterCount });
      }
    }
  } catch (error) {
    logSafely("manuscript.initialize", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Writing profile
// ---------------------------------------------------------------------------

export async function saveWritingProfileAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = writingProfileSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const project = await findOwnedProject(parsed.data.projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const { projectId, styleNotes, avoidNotes, ...rest } = parsed.data;
    const values = {
      projectId,
      userId,
      ...rest,
      styleNotes: styleNotes?.trim() || null,
      avoidNotes: avoidNotes?.trim() || null,
    };

    const db = getDb();
    await db
      .insert(writingProfiles)
      .values(values)
      .onConflictDoUpdate({
        target: writingProfiles.projectId,
        set: { ...values, updatedAt: new Date() },
        // The conflict target is the project, so without this a caller who
        // knew another author's project id could overwrite their voice.
        setWhere: eq(writingProfiles.userId, userId),
      });

    await recordManuscriptActivity(
      projectId,
      userId,
      "writing_profile_updated",
      "Updated the writing voice for this book",
    );
    revalidatePath(`/dashboard/projects/${projectId}/manuscript/writing-profile`);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.writing-profile", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Chapter brief
// ---------------------------------------------------------------------------

export async function saveChapterBriefAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = chapterBriefSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    // The chapter lookup is the ownership check: it resolves the project id
    // from stored data rather than accepting one from the payload, so a
    // caller cannot attach a brief to a project they do not own.
    const chapter = await findOwnedChapter(parsed.data.chapterId, userId);
    if (!chapter) return failure(CHAPTER_NOT_FOUND);

    const { chapterId, ...fields } = parsed.data;
    const values = {
      chapterId,
      projectId: chapter.projectId,
      userId,
      purpose: fields.purpose?.trim() || null,
      keyPoints: cleanList(fields.keyPoints),
      readerOutcome: fields.readerOutcome?.trim() || null,
      mustInclude: cleanList(fields.mustInclude),
      mustAvoid: cleanList(fields.mustAvoid),
      openingHook: fields.openingHook?.trim() || null,
      closingTransition: fields.closingTransition?.trim() || null,
      targetWordCount: fields.targetWordCount ?? null,
      toneNotes: fields.toneNotes?.trim() || null,
    };

    const db = getDb();
    await db
      .insert(chapterBriefs)
      .values(values)
      .onConflictDoUpdate({
        target: chapterBriefs.chapterId,
        set: { ...values, updatedAt: new Date() },
        setWhere: eq(chapterBriefs.userId, userId),
      });

    revalidateChapter(chapter.projectId, chapterId);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.brief", error);
    return failure(GENERIC_ERROR);
  }
}

function cleanList(values: string[] | undefined): string[] | null {
  const cleaned = (values ?? []).map((value) => value.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : null;
}

// ---------------------------------------------------------------------------
// Chapter content
// ---------------------------------------------------------------------------

export type ChapterSaveResult = {
  /** The version now current. The editor must send this on its next save. */
  version: number;
  /** Recomputed server-side from the stored body. */
  wordCount: number;
  savedAt: string;
  /** True when the write was refused because the chapter moved on. */
  stale?: boolean;
};

/**
 * Save a round of chapter edits.
 *
 * The editor sends the version it loaded. If the chapter has advanced
 * since — another tab, a generation, an applied AI edit — the save is
 * refused and the client is told, rather than having older text applied
 * over newer work. A refusal is reported as `stale`, not as success: the
 * autosave hook must keep treating the content as unsaved.
 */
export async function saveChapterAction(
  input: unknown,
): Promise<ActionResult<ChapterSaveResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = saveChapterSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const chapter = await findOwnedChapter(parsed.data.chapterId, userId);
    if (!chapter) return failure(CHAPTER_NOT_FOUND);

    const outcome = await writeChapterContent({
      chapterId: parsed.data.chapterId,
      userId,
      expectedVersion: parsed.data.expectedVersion,
      title: parsed.data.title,
      content: parsed.data.content,
      source: "edited",
      status: chapter.status === "not-started" ? "drafting" : undefined,
    });

    switch (outcome.kind) {
      case "not-found":
        return failure(CHAPTER_NOT_FOUND);
      case "approved":
        return failure("This chapter is approved. Reopen it before editing.");
      case "stale":
        return success({
          version: outcome.currentVersion,
          wordCount: chapter.wordCount,
          savedAt: new Date().toISOString(),
          stale: true,
        });
      case "saved": {
        await syncProjectProgress(chapter.projectId, userId);
        // Deliberately no revalidatePath here. Refreshing the route
        // remounts the editor, and a remount mid-keystroke discards
        // whatever the author typed while the save was in flight.
        return success({
          version: outcome.version,
          wordCount: outcome.wordCount,
          savedAt: new Date().toISOString(),
        });
      }
    }
  } catch (error) {
    logSafely("manuscript.save-chapter", error);
    return failure(GENERIC_ERROR);
  }
}

export async function setChapterStatusAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = chapterStatusSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const chapter = await findOwnedChapter(parsed.data.chapterId, userId);
    if (!chapter) return failure(CHAPTER_NOT_FOUND);

    // Approval has its own action because it carries extra rules; routing
    // it through the generic status setter would bypass them.
    if (parsed.data.status === "approved") {
      return failure("Use the approval action to approve a chapter.");
    }

    const db = getDb();
    await db
      .update(manuscriptChapters)
      .set({ status: parsed.data.status, approvedAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(manuscriptChapters.id, parsed.data.chapterId),
          eq(manuscriptChapters.userId, userId),
        ),
      );

    await syncManuscriptStatus(chapter.projectId, userId);
    revalidateChapter(chapter.projectId, parsed.data.chapterId);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.chapter-status", error);
    return failure(GENERIC_ERROR);
  }
}

export async function approveChapterAction(input: unknown): Promise<ActionResult> {
  return setApproval(input, true);
}

export async function reopenChapterAction(input: unknown): Promise<ActionResult> {
  return setApproval(input, false);
}

async function setApproval(input: unknown, approved: boolean): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = approveChapterSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const chapter = await findOwnedChapter(parsed.data.chapterId, userId);
    if (!chapter) return failure(CHAPTER_NOT_FOUND);

    const outcome = await setChapterApproval(parsed.data.chapterId, userId, approved);
    if (outcome.kind === "not-found") return failure(CHAPTER_NOT_FOUND);
    if (outcome.kind === "empty") {
      return failure("Write the chapter before approving it.");
    }

    await recordManuscriptActivity(
      chapter.projectId,
      userId,
      approved ? "chapter_approved" : "chapter_reopened",
      approved
        ? `Approved chapter ${chapter.chapterNumber}: ${chapter.title}`
        : `Reopened chapter ${chapter.chapterNumber}: ${chapter.title}`,
      { chapter: chapter.chapterNumber },
    );
    await syncManuscriptStatus(chapter.projectId, userId);
    revalidateChapter(chapter.projectId, parsed.data.chapterId);
    revalidatePath(`/dashboard/projects/${chapter.projectId}`);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.approval", error);
    return failure(GENERIC_ERROR);
  }
}

export async function restoreChapterVersionAction(
  input: unknown,
): Promise<ActionResult<{ version: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = restoreChapterVersionSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const chapter = await findOwnedChapter(parsed.data.chapterId, userId);
    if (!chapter) return failure(CHAPTER_NOT_FOUND);

    const outcome = await restoreChapterVersion(
      parsed.data.chapterId,
      userId,
      parsed.data.version,
    );
    switch (outcome.kind) {
      case "not-found":
        return failure(CHAPTER_NOT_FOUND);
      case "missing":
        return failure("That version could not be found.");
      case "approved":
        return failure("This chapter is approved. Reopen it before restoring a version.");
      case "restored": {
        await recordManuscriptActivity(
          chapter.projectId,
          userId,
          "chapter_restored",
          `Restored chapter ${chapter.chapterNumber} to an earlier version`,
          { chapter: chapter.chapterNumber, restoredFrom: parsed.data.version },
        );
        await syncManuscriptStatus(chapter.projectId, userId);
        revalidateChapter(chapter.projectId, parsed.data.chapterId);
        return success({ version: outcome.version });
      }
    }
  } catch (error) {
    logSafely("manuscript.restore", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

export async function createSectionAction(
  input: unknown,
): Promise<ActionResult<{ sectionId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = createSectionSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const chapter = await findOwnedChapter(parsed.data.chapterId, userId);
    if (!chapter) return failure(CHAPTER_NOT_FOUND);

    const db = getDb();
    const created = await db.transaction(async (tx) => {
      // Lock the chapter so two concurrent adds cannot both compute the
      // same next sort order and collide on the unique index.
      await tx
        .select({ id: manuscriptChapters.id })
        .from(manuscriptChapters)
        .where(
          and(
            eq(manuscriptChapters.id, parsed.data.chapterId),
            eq(manuscriptChapters.userId, userId),
          ),
        )
        .limit(1)
        .for("update");

      const [{ nextOrder, count }] = await tx
        .select({
          nextOrder: sql<number>`coalesce(max(${chapterSections.sortOrder}), -1) + 1`.mapWith(
            Number,
          ),
          count: sql<number>`count(*)`.mapWith(Number),
        })
        .from(chapterSections)
        .where(
          and(
            eq(chapterSections.chapterId, parsed.data.chapterId),
            eq(chapterSections.userId, userId),
          ),
        );

      if (count >= MANUSCRIPT_LIMITS.sectionsPerChapter) return null;

      const [row] = await tx
        .insert(chapterSections)
        .values({
          chapterId: parsed.data.chapterId,
          projectId: chapter.projectId,
          userId,
          sortOrder: nextOrder,
          title: parsed.data.title,
          summary: parsed.data.summary?.trim() || null,
          content: "",
          wordCount: 0,
          status: "planned",
        })
        .returning({ id: chapterSections.id });
      return row.id;
    });

    if (!created) {
      return failure(
        `A chapter can have at most ${MANUSCRIPT_LIMITS.sectionsPerChapter} sections.`,
      );
    }

    revalidateChapter(chapter.projectId, parsed.data.chapterId);
    return success({ sectionId: created });
  } catch (error) {
    logSafely("manuscript.create-section", error);
    return failure(GENERIC_ERROR);
  }
}

export async function saveSectionAction(
  input: unknown,
): Promise<ActionResult<{ wordCount: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = saveSectionSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const result = await writeSectionContent({
      sectionId: parsed.data.sectionId,
      userId,
      title: parsed.data.title,
      summary: parsed.data.summary?.trim() || null,
      content: parsed.data.content,
    });
    if (!result) return failure("That section could not be found.");
    return success({ wordCount: result.wordCount });
  } catch (error) {
    logSafely("manuscript.save-section", error);
    return failure(GENERIC_ERROR);
  }
}

export async function deleteSectionAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = deleteSectionSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const db = getDb();
    const deleted = await db
      .delete(chapterSections)
      .where(
        and(
          eq(chapterSections.id, parsed.data.sectionId),
          eq(chapterSections.userId, userId),
        ),
      )
      .returning({ chapterId: chapterSections.chapterId, projectId: chapterSections.projectId });
    if (deleted.length === 0) return failure("That section could not be found.");

    revalidateChapter(deleted[0].projectId, deleted[0].chapterId);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.delete-section", error);
    return failure(GENERIC_ERROR);
  }
}

/**
 * Fold the chapter's drafted sections into its body.
 *
 * An explicit step, not something that happens on every section save: the
 * chapter body is what gets exported, and silently rewriting it whenever a
 * section changed would discard edits the author made to the assembled
 * text. It also goes through the ordinary version check, so composing is
 * as recoverable as any other write.
 */
export async function composeChapterAction(
  input: unknown,
): Promise<ActionResult<ChapterSaveResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = approveChapterSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const loaded = await findChapterWithContext(parsed.data.chapterId, userId);
    if (!loaded) return failure(CHAPTER_NOT_FOUND);

    const sections = await listChapterSections(parsed.data.chapterId, userId);
    const composed = composeChapterFromSections(sections);
    if (!composed) return failure("None of the sections have been written yet.");

    const outcome = await writeChapterContent({
      chapterId: parsed.data.chapterId,
      userId,
      // Composition reads the sections and writes the chapter in one go;
      // there is no editor state to be stale against.
      expectedVersion: null,
      content: composed,
      source: "section-generated",
      status: "drafted",
    });
    if (outcome.kind !== "saved") {
      return failure(
        outcome.kind === "approved"
          ? "This chapter is approved. Reopen it before composing."
          : CHAPTER_NOT_FOUND,
      );
    }

    await syncManuscriptStatus(loaded.chapter.projectId, userId);
    revalidateChapter(loaded.chapter.projectId, parsed.data.chapterId);
    return success({
      version: outcome.version,
      wordCount: outcome.wordCount,
      savedAt: new Date().toISOString(),
    });
  } catch (error) {
    logSafely("manuscript.compose", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

export async function createSourceAction(
  input: unknown,
): Promise<ActionResult<{ sourceId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = sourceSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const project = await findOwnedProject(parsed.data.projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const db = getDb();
    const [row] = await db
      .insert(projectSources)
      .values({
        projectId: parsed.data.projectId,
        userId,
        title: parsed.data.title,
        sourceType: parsed.data.sourceType,
        content: parsed.data.content,
        attribution: parsed.data.attribution?.trim() || null,
      })
      .returning({ id: projectSources.id });

    // The title only — a source's content is the author's private
    // material and has no place in an activity feed.
    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "source_added",
      `Added a source: ${parsed.data.title}`,
    );
    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript/sources`);
    return success({ sourceId: row.id });
  } catch (error) {
    logSafely("manuscript.create-source", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateSourceAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = updateSourceSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const db = getDb();
    // Scoped by source id *and* user; the project id in the payload is not
    // trusted to decide which row is touched.
    const updated = await db
      .update(projectSources)
      .set({
        title: parsed.data.title,
        sourceType: parsed.data.sourceType,
        content: parsed.data.content,
        attribution: parsed.data.attribution?.trim() || null,
        updatedAt: new Date(),
      })
      .where(
        and(eq(projectSources.id, parsed.data.sourceId), eq(projectSources.userId, userId)),
      )
      .returning({ projectId: projectSources.projectId });
    if (updated.length === 0) return failure(SOURCE_NOT_FOUND);

    revalidatePath(`/dashboard/projects/${updated[0].projectId}/manuscript/sources`);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.update-source", error);
    return failure(GENERIC_ERROR);
  }
}

export async function deleteSourceAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = deleteSourceSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const db = getDb();
    const deleted = await db
      .delete(projectSources)
      .where(
        and(eq(projectSources.id, parsed.data.sourceId), eq(projectSources.userId, userId)),
      )
      .returning({ projectId: projectSources.projectId });
    if (deleted.length === 0) return failure(SOURCE_NOT_FOUND);

    revalidatePath(`/dashboard/projects/${deleted[0].projectId}/manuscript/sources`);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.delete-source", error);
    return failure(GENERIC_ERROR);
  }
}

/**
 * Attach a source to a chapter.
 *
 * Both ids are resolved against the caller *and* checked to belong to the
 * same project before the link is written. That second check is what stops
 * material from one book being pulled into another — the case the schema's
 * comment calls out and the one a prompt must never be able to reach.
 */
export async function linkSourceAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = linkSourceSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const chapter = await findOwnedChapter(parsed.data.chapterId, userId);
    if (!chapter) return failure(CHAPTER_NOT_FOUND);

    const source = await findOwnedSource(parsed.data.sourceId, userId);
    if (!source) return failure(SOURCE_NOT_FOUND);
    if (source.projectId !== chapter.projectId) {
      // Same reply as a missing source: the caller learns nothing about
      // what exists in their other projects, let alone anyone else's.
      return failure(SOURCE_NOT_FOUND);
    }

    const db = getDb();
    await db
      .insert(chapterSourceLinks)
      .values({
        chapterId: parsed.data.chapterId,
        sourceId: parsed.data.sourceId,
        projectId: chapter.projectId,
        userId,
        note: parsed.data.note?.trim() || null,
      })
      .onConflictDoNothing();

    revalidateChapter(chapter.projectId, parsed.data.chapterId);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.link-source", error);
    return failure(GENERIC_ERROR);
  }
}

export async function unlinkSourceAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = unlinkSourceSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const db = getDb();
    const deleted = await db
      .delete(chapterSourceLinks)
      .where(
        and(
          eq(chapterSourceLinks.chapterId, parsed.data.chapterId),
          eq(chapterSourceLinks.sourceId, parsed.data.sourceId),
          eq(chapterSourceLinks.userId, userId),
        ),
      )
      .returning({ projectId: chapterSourceLinks.projectId });
    if (deleted.length === 0) return failure(SOURCE_NOT_FOUND);

    revalidateChapter(deleted[0].projectId, parsed.data.chapterId);
    return success(undefined);
  } catch (error) {
    logSafely("manuscript.unlink-source", error);
    return failure(GENERIC_ERROR);
  }
}

/** Re-export for pages that need the workspace without another import path. */
export async function getManuscriptForProject(projectId: string) {
  const userId = await getCurrentUserId();
  if (!userId) return null;
  return findManuscript(projectId, userId);
}
