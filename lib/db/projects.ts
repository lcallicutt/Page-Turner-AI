import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  bookPlans,
  chapterPlanItems,
  projectActivities,
  projects,
  type BookPlan,
  type ChapterPlanItem,
  type Project,
} from "@/db/schema";
import type { ProjectSort } from "@/lib/validations/project";

export type ProjectWithPlan = {
  project: Project;
  plan: BookPlan | null;
  chapters: ChapterPlanItem[];
};

/**
 * Load a project **scoped to its owner**.
 *
 * Ownership is part of the WHERE clause rather than a post-fetch check, so a
 * project belonging to someone else is indistinguishable from one that does
 * not exist — callers get `null` either way and render a plain not-found.
 * This is the single guard against insecure direct object references.
 */
export async function findOwnedProject(
  projectId: string,
  userId: string,
): Promise<Project | null> {
  const db = getDb();
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);
  return project ?? null;
}

/** Owned project plus its planning record and chapters, in one place. */
export async function findOwnedProjectWithPlan(
  projectId: string,
  userId: string,
): Promise<ProjectWithPlan | null> {
  const project = await findOwnedProject(projectId, userId);
  if (!project) return null;

  const db = getDb();
  const [plan] = await db
    .select()
    .from(bookPlans)
    .where(and(eq(bookPlans.projectId, projectId), eq(bookPlans.userId, userId)))
    .limit(1);

  const chapters = await db
    .select()
    .from(chapterPlanItems)
    .where(and(eq(chapterPlanItems.projectId, projectId), eq(chapterPlanItems.userId, userId)))
    .orderBy(asc(chapterPlanItems.sortOrder));

  return { project, plan: plan ?? null, chapters };
}

const sortClauses = {
  recent: desc(projects.updatedAt),
  oldest: asc(projects.createdAt),
  title: asc(projects.title),
  progress: desc(projects.progressPercentage),
} as const;

/**
 * List the caller's projects. Selects only the columns the cards render —
 * planning prose is never loaded for a list view.
 */
export async function listOwnedProjects(
  userId: string,
  options: { sort?: ProjectSort; includeArchived?: boolean } = {},
) {
  const { sort = "recent", includeArchived = false } = options;
  const db = getDb();

  const conditions = [eq(projects.userId, userId)];
  if (!includeArchived) {
    conditions.push(isNull(projects.archivedAt));
  }

  return db
    .select({
      id: projects.id,
      title: projects.title,
      bookType: projects.bookType,
      status: projects.status,
      currentStage: projects.currentStage,
      progressPercentage: projects.progressPercentage,
      updatedAt: projects.updatedAt,
      archivedAt: projects.archivedAt,
    })
    .from(projects)
    .where(and(...conditions))
    .orderBy(sortClauses[sort]);
}

/** Most recent activity entries for the dashboard feed. */
export async function listRecentActivity(userId: string, limit = 5) {
  const db = getDb();
  return db
    .select({
      id: projectActivities.id,
      projectId: projectActivities.projectId,
      activityType: projectActivities.activityType,
      description: projectActivities.description,
      createdAt: projectActivities.createdAt,
    })
    .from(projectActivities)
    .where(eq(projectActivities.userId, userId))
    .orderBy(desc(projectActivities.createdAt))
    .limit(limit);
}

/**
 * Record that a project was opened.
 *
 * Deliberately **not** a server action: it is called from server components
 * that have already authorized the caller. Exporting it from a `"use server"`
 * module would expose it as a client-callable endpoint taking a user id.
 * Best-effort — a failure here must never break rendering.
 */
export async function touchProjectOpened(projectId: string, userId: string) {
  try {
    const db = getDb();
    await db
      .update(projects)
      .set({ lastOpenedAt: sql`now()` })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  } catch (error) {
    console.error(
      `[touch-project] Update failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
  }
}
