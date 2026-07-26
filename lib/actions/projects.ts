"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  bookPlans,
  chapterPlanItems,
  projectActivities,
  projects,
  type NewProjectActivity,
} from "@/db/schema";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject, findOwnedProjectWithPlan } from "@/lib/db/projects";
import { calculateProjectProgress } from "@/lib/planning/progress";
import { buildCopyTitle } from "@/lib/planning/copy-title";
import {
  createProjectSchema,
  deleteProjectSchema,
  duplicateProjectSchema,
  projectActionSchema,
  updateProjectSchema,
} from "@/lib/validations/project";
import {
  failure,
  fromZodError,
  logSafely,
  success,
  GENERIC_ERROR,
  NOT_FOUND_ERROR,
  type ActionResult,
} from "./action-result";

/** Recompute a project's stored progress from its saved plan. */
async function syncProjectProgress(projectId: string, userId: string) {
  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) return;
  const db = getDb();
  await db
    .update(projects)
    .set({ progressPercentage: calculateProjectProgress(loaded.plan, loaded.chapters) })
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
}

/** Record an activity entry. Never stores user prose — titles only. */
async function recordActivity(entry: NewProjectActivity) {
  const db = getDb();
  await db.insert(projectActivities).values(entry);
}

export async function createProjectAction(
  input: unknown,
): Promise<ActionResult<{ projectId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = createProjectSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { title, internalDescription, bookType } = parsed.data;

  try {
    const db = getDb();
    const projectId = await db.transaction(async (tx) => {
      const [project] = await tx
        .insert(projects)
        .values({
          userId,
          title,
          internalDescription: internalDescription || null,
          bookType,
          // Lifecycle status is server-owned; every project starts here.
          status: "planning",
          currentStage: "book-vision",
          progressPercentage: 0,
          lastOpenedAt: new Date(),
        })
        .returning({ id: projects.id });

      await tx.insert(bookPlans).values({ projectId: project.id, userId });

      await tx.insert(projectActivities).values({
        projectId: project.id,
        userId,
        activityType: "project_created",
        description: `Created "${title}"`,
      });

      return project.id;
    });

    revalidatePath("/dashboard/projects");
    revalidatePath("/dashboard");
    return success({ projectId });
  } catch (error) {
    logSafely("create-project", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateProjectAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = updateProjectSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId, title, internalDescription, bookType } = parsed.data;

  try {
    const existing = await findOwnedProject(projectId, userId);
    if (!existing) return failure(NOT_FOUND_ERROR);

    const db = getDb();
    // Only whitelisted columns are ever written — ownership and progress
    // fields are not assignable from client input.
    await db
      .update(projects)
      .set({
        ...(title !== undefined ? { title } : {}),
        ...(internalDescription !== undefined
          ? { internalDescription: internalDescription || null }
          : {}),
        ...(bookType !== undefined ? { bookType } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    if (title && title !== existing.title) {
      await recordActivity({
        projectId,
        userId,
        activityType: "project_renamed",
        description: `Renamed to "${title}"`,
      });
    }

    revalidatePath("/dashboard/projects");
    revalidatePath(`/dashboard/projects/${projectId}`);
    return success(undefined);
  } catch (error) {
    logSafely("update-project", error);
    return failure(GENERIC_ERROR);
  }
}

export async function archiveProjectAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = projectActionSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId } = parsed.data;

  try {
    const existing = await findOwnedProject(projectId, userId);
    if (!existing) return failure(NOT_FOUND_ERROR);

    const db = getDb();
    const isArchiving = existing.archivedAt === null;

    // `archived_at` is the single source of truth for archived state. Leaving
    // `status` untouched means restoring returns the project to whatever
    // lifecycle stage it was actually in, rather than resetting it to
    // "planning".
    await db
      .update(projects)
      .set({
        archivedAt: isArchiving ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    await recordActivity({
      projectId,
      userId,
      activityType: isArchiving ? "project_archived" : "project_restored",
      description: isArchiving
        ? `Archived "${existing.title}"`
        : `Restored "${existing.title}"`,
    });

    revalidatePath("/dashboard/projects");
    return success(undefined);
  } catch (error) {
    logSafely("archive-project", error);
    return failure(GENERIC_ERROR);
  }
}

export async function deleteProjectAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = deleteProjectSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId, confirmationTitle } = parsed.data;

  try {
    const existing = await findOwnedProject(projectId, userId);
    if (!existing) return failure(NOT_FOUND_ERROR);

    // The expected title comes from the owned row, never from the client.
    if (confirmationTitle.trim() !== existing.title.trim()) {
      return failure("The title you typed doesn't match this project.");
    }

    const db = getDb();
    // Child rows cascade via foreign keys.
    await db
      .delete(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    revalidatePath("/dashboard/projects");
    revalidatePath("/dashboard");
    return success(undefined);
  } catch (error) {
    logSafely("delete-project", error);
    return failure(GENERIC_ERROR);
  }
}

/**
 * Duplicate a project with its plan and chapters, inside one transaction so
 * a partial copy can never be left behind. Billing, export, and AI-usage
 * records are deliberately not copied.
 */
export async function duplicateProjectAction(
  input: unknown,
): Promise<ActionResult<{ projectId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = duplicateProjectSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const { projectId } = parsed.data;

  try {
    const source = await findOwnedProject(projectId, userId);
    if (!source) return failure(NOT_FOUND_ERROR);

    const db = getDb();
    const newProjectId = await db.transaction(async (tx) => {
      const [copy] = await tx
        .insert(projects)
        .values({
          userId,
          title: buildCopyTitle(source.title),
          internalDescription: source.internalDescription,
          bookType: source.bookType,
          status: "planning",
          currentStage: source.currentStage,
          // Progress is recomputed below from the copy's own plan — carrying
          // the source's number over would misreport the duplicate until its
          // first save, since completion is reset on the copy.
          progressPercentage: 0,
          lastOpenedAt: new Date(),
        })
        .returning({ id: projects.id });

      const [sourcePlan] = await tx
        .select()
        .from(bookPlans)
        .where(and(eq(bookPlans.projectId, projectId), eq(bookPlans.userId, userId)))
        .limit(1);

      if (sourcePlan) {
        const {
          id: _id,
          projectId: _projectId,
          userId: _userId,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          planningCompletedAt: _completedAt,
          ...planContent
        } = sourcePlan;
        // Planning content carries over; completion is reset so the copy is
        // treated as a fresh plan the user can revise.
        await tx.insert(bookPlans).values({
          ...planContent,
          projectId: copy.id,
          userId,
          planningCompletedAt: null,
        });
      } else {
        await tx.insert(bookPlans).values({ projectId: copy.id, userId });
      }

      const sourceChapters = await tx
        .select()
        .from(chapterPlanItems)
        .where(
          and(eq(chapterPlanItems.projectId, projectId), eq(chapterPlanItems.userId, userId)),
        );

      if (sourceChapters.length > 0) {
        await tx.insert(chapterPlanItems).values(
          sourceChapters.map((chapter) => ({
            projectId: copy.id,
            userId,
            chapterNumber: chapter.chapterNumber,
            workingTitle: chapter.workingTitle,
            mainTopic: chapter.mainTopic,
            keyPoints: chapter.keyPoints,
            readerOutcome: chapter.readerOutcome,
            estimatedWordCount: chapter.estimatedWordCount,
            sortOrder: chapter.sortOrder,
          })),
        );
      }

      await tx.insert(projectActivities).values({
        projectId: copy.id,
        userId,
        activityType: "project_duplicated",
        description: `Duplicated "${source.title}"`,
      });

      return copy.id;
    });

    // Derive the copy's progress from its own (completion-reset) plan.
    await syncProjectProgress(newProjectId, userId);

    revalidatePath("/dashboard/projects");
    return success({ projectId: newProjectId });
  } catch (error) {
    logSafely("duplicate-project", error);
    return failure(GENERIC_ERROR);
  }
}
