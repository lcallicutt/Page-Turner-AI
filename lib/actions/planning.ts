"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { bookPlans, chapterPlanItems, projectActivities, projects } from "@/db/schema";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject, findOwnedProjectWithPlan } from "@/lib/db/projects";
import {
  calculatePlanningProgress,
  calculateProjectProgress,
  canCompletePlanning,
} from "@/lib/planning/progress";
import {
  getStep,
  getStepIndex,
  isPlanningStepKey,
  type PlanningStepKey,
} from "@/lib/planning/steps";
import {
  chapterPlanSchema,
  completePlanningSchema,
  planningStepPayloadSchema,
} from "@/lib/validations/planning";
import { projectTitleSchema } from "@/lib/validations/project";
import {
  failure,
  fromZodError,
  logSafely,
  success,
  GENERIC_ERROR,
  NOT_FOUND_ERROR,
  type ActionResult,
} from "./action-result";

export type SaveResult = {
  planningProgress: number;
  projectProgress: number;
  savedAt: string;
};

/**
 * Recompute and persist progress from the plan's actual contents.
 *
 * Progress is always derived server-side from saved data — never taken from
 * the client and never inferred from which route the user is on.
 *
 * `furthestStage` only ever moves the recorded stage *forward*. Editing an
 * earlier step is normal and must not rewind "Continue" to that step.
 */
async function syncProgress(
  projectId: string,
  userId: string,
  furthestStage?: PlanningStepKey,
): Promise<{ planningProgress: number; projectProgress: number }> {
  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) return { planningProgress: 0, projectProgress: 0 };

  const planningProgress = calculatePlanningProgress(loaded.plan, loaded.chapters);
  const projectProgress = calculateProjectProgress(loaded.plan, loaded.chapters);

  const currentStage = loaded.project.currentStage as PlanningStepKey;
  const advancesStage =
    furthestStage !== undefined && getStepIndex(furthestStage) > getStepIndex(currentStage);

  const db = getDb();
  await db
    .update(projects)
    .set({
      progressPercentage: projectProgress,
      ...(advancesStage ? { currentStage: furthestStage } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

  return { planningProgress, projectProgress };
}

/**
 * Autosave one wizard step. The discriminated payload schema means a step
 * can only ever write its own section's columns — there is no path for a
 * client to set ownership, progress, or completion fields.
 */
export async function savePlanningStepAction(
  input: unknown,
): Promise<ActionResult<SaveResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = planningStepPayloadSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { step, projectId, values } = parsed.data;

  try {
    const project = await findOwnedProject(projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const db = getDb();

    // The Book Vision step's working title doubles as the project title.
    if (step === "book-vision" && values.workingTitle) {
      const title = projectTitleSchema.safeParse(values.workingTitle);
      if (title.success && title.data !== project.title) {
        await db
          .update(projects)
          .set({ title: title.data, updatedAt: new Date() })
          .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
      }
    }

    const { workingTitle: _workingTitle, ...planValues } = values as typeof values & {
      workingTitle?: string;
    };

    await db
      .insert(bookPlans)
      .values({ projectId, userId, ...planValues })
      .onConflictDoUpdate({
        target: bookPlans.projectId,
        set: { ...planValues, updatedAt: new Date() },
      });

    const progress = await syncProgress(projectId, userId, step);

    revalidatePath(`/dashboard/projects/${projectId}`);
    return success({ ...progress, savedAt: new Date().toISOString() });
  } catch (error) {
    logSafely("save-planning-step", error);
    return failure("We couldn't save your changes. Check your connection and try again.");
  }
}

/**
 * Replace the chapter plan wholesale. Reordering, adding, and removing all
 * flow through here, inside a transaction, so chapter numbers and sort order
 * stay consistent with what the user sees.
 */
export async function saveChapterPlanAction(input: unknown): Promise<ActionResult<SaveResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = chapterPlanSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId, chapters } = parsed.data;

  try {
    const project = await findOwnedProject(projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .delete(chapterPlanItems)
        .where(
          and(eq(chapterPlanItems.projectId, projectId), eq(chapterPlanItems.userId, userId)),
        );

      if (chapters.length > 0) {
        await tx.insert(chapterPlanItems).values(
          chapters.map((chapter, index) => ({
            projectId,
            userId,
            // Numbering is always derived from position, so reordering
            // cannot leave stale chapter numbers behind.
            chapterNumber: index + 1,
            sortOrder: index,
            workingTitle: chapter.workingTitle || null,
            mainTopic: chapter.mainTopic || null,
            keyPoints: chapter.keyPoints?.filter((p) => p.trim().length > 0) ?? null,
            readerOutcome: chapter.readerOutcome || null,
            estimatedWordCount: chapter.estimatedWordCount ?? null,
          })),
        );
      }
    });

    const progress = await syncProgress(projectId, userId, "chapter-plan");

    revalidatePath(`/dashboard/projects/${projectId}`);
    return success({ ...progress, savedAt: new Date().toISOString() });
  } catch (error) {
    logSafely("save-chapter-plan", error);
    return failure("We couldn't save your chapters. Check your connection and try again.");
  }
}

/**
 * Add a "step completed" entry to the activity feed.
 *
 * Idempotent per step: continuing through the same step repeatedly (or
 * revisiting it later) must not fill the feed with duplicates.
 */
export async function recordStepCompletedAction(input: {
  projectId: string;
  step: string;
}): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");
  if (!isPlanningStepKey(input.step)) return failure(GENERIC_ERROR);

  try {
    const project = await findOwnedProject(input.projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const db = getDb();
    const [existing] = await db
      .select({ id: projectActivities.id })
      .from(projectActivities)
      .where(
        and(
          eq(projectActivities.projectId, input.projectId),
          eq(projectActivities.userId, userId),
          eq(projectActivities.activityType, "planning_step_completed"),
          sql`${projectActivities.metadata}->>'step' = ${input.step}`,
        ),
      )
      .limit(1);

    if (existing) return success(undefined);

    await db.insert(projectActivities).values({
      projectId: input.projectId,
      userId,
      activityType: "planning_step_completed",
      description: `Completed ${getStep(input.step).title}`,
      metadata: { step: input.step },
    });

    return success(undefined);
  } catch (error) {
    logSafely("record-step-completed", error);
    return failure(GENERIC_ERROR);
  }
}

/**
 * Mark the whole plan complete. Re-validates the requirements server-side —
 * a client cannot complete a plan by calling this early.
 */
export async function completePlanningAction(
  input: unknown,
): Promise<ActionResult<SaveResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = completePlanningSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId } = parsed.data;

  try {
    const loaded = await findOwnedProjectWithPlan(projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);

    // Already complete: report success without writing a duplicate activity
    // entry or moving the original completion timestamp.
    if (loaded.plan?.planningCompletedAt) {
      return success({
        planningProgress: calculatePlanningProgress(loaded.plan, loaded.chapters),
        projectProgress: calculateProjectProgress(loaded.plan, loaded.chapters),
        savedAt: loaded.plan.planningCompletedAt.toISOString(),
      });
    }

    if (!canCompletePlanning(loaded.plan, loaded.chapters)) {
      return failure(
        "A few required answers are still missing. Complete each section, then mark your plan complete.",
      );
    }

    const db = getDb();
    const completedAt = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(bookPlans)
        .set({ planningCompletedAt: completedAt, updatedAt: completedAt })
        .where(and(eq(bookPlans.projectId, projectId), eq(bookPlans.userId, userId)));

      await tx.insert(projectActivities).values({
        projectId,
        userId,
        activityType: "planning_completed",
        description: `Completed planning for "${loaded.project.title}"`,
      });
    });

    const progress = await syncProgress(projectId, userId, "plan-summary");

    revalidatePath(`/dashboard/projects/${projectId}`);
    revalidatePath("/dashboard/projects");
    revalidatePath("/dashboard");
    return success({ ...progress, savedAt: completedAt.toISOString() });
  } catch (error) {
    logSafely("complete-planning", error);
    return failure(GENERIC_ERROR);
  }
}
