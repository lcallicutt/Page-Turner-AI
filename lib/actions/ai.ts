"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { projectActivities, projects } from "@/db/schema";
import { getCurrentUserId } from "@/lib/auth/current-user";
import {
  acceptPositioning,
  restoreOutlineVersion,
  saveOutlineDraft,
  selectTitle,
  type OutlineChapterDraft,
} from "@/lib/ai/features";
import { findCurrentOutline } from "@/lib/db/ai";
import { findOwnedProject } from "@/lib/db/projects";
import { syncProjectProgress } from "@/lib/db/progress";
import {
  acceptPositioningSchema,
  approveOutlineSchema,
  restoreOutlineSchema,
  saveOutlineSchema,
  selectTitleSchema,
} from "@/lib/validations/ai";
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
 * Server actions for the AI workflow's *non-generation* mutations.
 * Generation itself goes through the POST route handlers under
 * /api/projects/[projectId]/ai — this module only records decisions the
 * author makes about already-generated content, plus outline editing.
 */

export async function acceptPositioningAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = acceptPositioningSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const project = await findOwnedProject(parsed.data.projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const accepted = await acceptPositioning(
      parsed.data.projectId,
      userId,
      parsed.data.recommendationId,
    );
    if (!accepted) return failure(NOT_FOUND_ERROR);

    revalidatePath(`/dashboard/projects/${parsed.data.projectId}`);
    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/ai-positioning`);
    return success(undefined);
  } catch (error) {
    logSafely("accept-positioning", error);
    return failure(GENERIC_ERROR);
  }
}

export async function selectTitleAction(
  input: unknown,
): Promise<ActionResult<{ title: string; subtitle: string | null }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = selectTitleSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const project = await findOwnedProject(parsed.data.projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const selection =
      parsed.data.kind === "option"
        ? { kind: "option" as const, titleOptionId: parsed.data.titleOptionId }
        : {
            kind: "custom" as const,
            title: parsed.data.title,
            subtitle: parsed.data.subtitle?.trim() ? parsed.data.subtitle : null,
          };

    const result = await selectTitle(parsed.data.projectId, userId, selection);
    if (!result) return failure(NOT_FOUND_ERROR);

    revalidatePath(`/dashboard/projects/${parsed.data.projectId}`);
    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/titles`);
    return success(result);
  } catch (error) {
    logSafely("select-title", error);
    return failure(GENERIC_ERROR);
  }
}

export type OutlineSaveResult = {
  version: number;
  savedAt: string;
  /**
   * The outline version that is current after this save.
   *
   * The first edit to a generated or restored outline snapshots a *new*
   * working-copy version, so the id the editor started from stops being
   * current. The editor tracks this value and sends it on the next save;
   * without it every save after the first would be rejected as stale.
   */
  outlineId: string;
  /**
   * True when the edit was discarded because the outline had moved on for
   * a reason other than this editor's own saves — a regeneration, a
   * restore, or an edit from another tab.
   */
  stale?: boolean;
};

/**
 * Save outline edits.
 *
 * The first edit after a generated/restored version snapshots into a *new*
 * "edited" version (the working copy); subsequent autosaves update that
 * working copy in place. Generated and restored versions are never mutated,
 * so restore points stay trustworthy while autosave doesn't mint a version
 * per keystroke burst. Editing an approved outline moves it back to draft —
 * approval always refers to a specific outline state.
 *
 * Concurrency: the whole read-decide-write runs in one transaction that
 * locks the project row first. That closes two races. A late autosave from
 * an editor that has since been replaced (the user hit "generate new
 * outline", or restored a version) carries a stale `outlineId` and is
 * discarded instead of clobbering the new content. And an approval landing
 * in another tab can no longer slip between reading `outlineStatus` and
 * writing, which would have rewritten the approved snapshot in place.
 */
export async function saveOutlineAction(
  input: unknown,
): Promise<ActionResult<OutlineSaveResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = saveOutlineSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId } = parsed.data;

  try {
    const chapters: OutlineChapterDraft[] = parsed.data.chapters.map((chapter) => ({
      title: chapter.title,
      summary: chapter.summary?.trim() ? chapter.summary : null,
      keyPoints:
        chapter.keyPoints && chapter.keyPoints.filter((p) => p.trim()).length > 0
          ? chapter.keyPoints.filter((p) => p.trim())
          : null,
      readerOutcome: chapter.readerOutcome?.trim() ? chapter.readerOutcome : null,
      estimatedWordCount: chapter.estimatedWordCount ?? null,
      sections: chapter.sections && chapter.sections.length > 0 ? chapter.sections : null,
    }));

    const content = {
      introductionSummary: parsed.data.introductionSummary?.trim() || null,
      introductionHook: parsed.data.introductionHook?.trim() || null,
      conclusionSummary: parsed.data.conclusionSummary?.trim() || null,
      conclusionCallToAction: parsed.data.conclusionCallToAction?.trim() || null,
      chapters,
    };

    const outcome = await saveOutlineDraft(projectId, userId, parsed.data.outlineId, content);

    if (outcome.kind === "not-found") return failure(NOT_FOUND_ERROR);
    if (outcome.kind === "no-outline") {
      return failure("Generate an outline before editing it.");
    }
    if (outcome.kind === "stale") {
      revalidatePath(`/dashboard/projects/${projectId}/outline`);
      return success({
        version: outcome.version,
        outlineId: outcome.outlineId,
        savedAt: new Date().toISOString(),
        stale: true,
      });
    }

    await syncProjectProgress(projectId, userId);

    // Deliberately no revalidatePath here. The editor already holds what
    // was just saved, and revalidating re-renders the page — which remounts
    // the editor whenever this save minted a new version, discarding any
    // keystrokes typed while the save was in flight. These routes are
    // dynamic, so navigating elsewhere still reads fresh data.
    return success({
      version: outcome.version,
      outlineId: outcome.outlineId,
      savedAt: new Date().toISOString(),
    });
  } catch (error) {
    logSafely("save-outline", error);
    return failure("We couldn't save your outline. Check your connection and try again.");
  }
}

export async function restoreOutlineVersionAction(
  input: unknown,
): Promise<ActionResult<{ version: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = restoreOutlineSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId, version } = parsed.data;

  try {
    const outcome = await restoreOutlineVersion(projectId, userId, version);

    if (outcome.kind === "not-found") return failure(NOT_FOUND_ERROR);
    if (outcome.kind === "missing") {
      return failure("That outline version could not be found.");
    }
    if (outcome.kind === "already-current") {
      return success({ version: outcome.version });
    }

    await syncProjectProgress(projectId, userId);

    revalidatePath(`/dashboard/projects/${projectId}/outline`);
    revalidatePath(`/dashboard/projects/${projectId}/outline/review`);
    return success({ version: outcome.version });
  } catch (error) {
    logSafely("restore-outline", error);
    return failure(GENERIC_ERROR);
  }
}

/**
 * Approve the current outline. Approval is re-validated server-side: there
 * must actually be a current outline with at least one chapter.
 */
export async function approveOutlineAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = approveOutlineSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId } = parsed.data;

  try {
    // Locks the project row for the same reason saving and restoring do:
    // approval and a concurrent autosave both write outline_status, and
    // whichever read stale state would undo the other.
    const db = getDb();
    const outcome = await db.transaction(async (tx) => {
      const [project] = await tx
        .select()
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
        .limit(1)
        .for("update");
      if (!project) return { kind: "not-found" as const };

      const current = await findCurrentOutline(projectId, userId, tx);
      if (!current || current.chapters.length === 0) {
        return { kind: "no-outline" as const };
      }

      // Idempotent: approving an already-approved outline changes nothing.
      if (project.outlineStatus === "approved") {
        return { kind: "already-approved" as const };
      }

      await tx
        .update(projects)
        .set({
          outlineStatus: "approved",
          outlineApprovedAt: new Date(),
          aiStage: "outline-approved",
          updatedAt: new Date(),
        })
        .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

      await tx.insert(projectActivities).values({
        projectId,
        userId,
        activityType: "outline_approved",
        description: `Approved the outline for "${project.title}"`,
      });

      return { kind: "approved" as const };
    });

    if (outcome.kind === "not-found") return failure(NOT_FOUND_ERROR);
    if (outcome.kind === "no-outline") {
      return failure("Generate an outline before approving it.");
    }
    if (outcome.kind === "approved") {
      await syncProjectProgress(projectId, userId);
    }

    revalidatePath(`/dashboard/projects/${projectId}`);
    revalidatePath(`/dashboard/projects/${projectId}/outline`);
    revalidatePath(`/dashboard/projects/${projectId}/outline/review`);
    revalidatePath("/dashboard");
    return success(undefined);
  } catch (error) {
    logSafely("approve-outline", error);
    return failure(GENERIC_ERROR);
  }
}
