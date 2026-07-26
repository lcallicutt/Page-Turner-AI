import "server-only";
import { count, desc, eq, isNull, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  bookPlans,
  chapterPlanItems,
  projects,
  resourceProgress,
  userAccess,
  users,
  type UserAccess,
} from "@/db/schema";
import { calculatePlanningProgress } from "@/lib/planning/progress";

export type DashboardSummary = {
  projectCount: number;
  resourcesCompleted: number;
  access: UserAccess | null;
  /** Planning progress of the most recently updated active project, 0–100. */
  latestPlanningProgress: number;
};

/**
 * Aggregate the numbers shown on the dashboard overview. Returns null when
 * the database is unreachable so the shell can render with placeholders
 * instead of crashing the whole dashboard.
 */
export async function getDashboardSummary(
  clerkUserId: string,
): Promise<DashboardSummary | null> {
  try {
    const db = getDb();
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.clerkUserId, clerkUserId))
      .limit(1);
    if (!user) {
      return {
        projectCount: 0,
        resourcesCompleted: 0,
        access: null,
        latestPlanningProgress: 0,
      };
    }

    const [projectRow] = await db
      .select({ value: count() })
      .from(projects)
      .where(and(eq(projects.userId, user.id), isNull(projects.archivedAt)));

    const [completedRow] = await db
      .select({ value: count() })
      .from(resourceProgress)
      .where(eq(resourceProgress.userId, user.id));

    const [access] = await db
      .select()
      .from(userAccess)
      .where(eq(userAccess.userId, user.id))
      .limit(1);

    return {
      projectCount: projectRow?.value ?? 0,
      resourcesCompleted: completedRow?.value ?? 0,
      access: access ?? null,
      latestPlanningProgress: await getLatestPlanningProgress(user.id),
    };
  } catch (error) {
    console.error(
      `[dashboard-summary] Query failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
    return null;
  }
}

/**
 * Planning progress for the user's **most recently updated** active project.
 *
 * Named for exactly what it returns: with several projects in flight this is
 * the one the user touched last, not the furthest along. Callers must label
 * it accordingly so the number is never mistaken for an aggregate.
 */
export async function getLatestPlanningProgress(userId: string): Promise<number> {
  const db = getDb();

  const [latest] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.userId, userId), isNull(projects.archivedAt)))
    .orderBy(desc(projects.updatedAt))
    .limit(1);

  if (!latest) return 0;

  const [plan] = await db
    .select()
    .from(bookPlans)
    .where(and(eq(bookPlans.projectId, latest.id), eq(bookPlans.userId, userId)))
    .limit(1);

  const chapters = await db
    .select({
      workingTitle: chapterPlanItems.workingTitle,
      mainTopic: chapterPlanItems.mainTopic,
      keyPoints: chapterPlanItems.keyPoints,
      readerOutcome: chapterPlanItems.readerOutcome,
    })
    .from(chapterPlanItems)
    .where(and(eq(chapterPlanItems.projectId, latest.id), eq(chapterPlanItems.userId, userId)));

  return calculatePlanningProgress(plan ?? null, chapters as never);
}
