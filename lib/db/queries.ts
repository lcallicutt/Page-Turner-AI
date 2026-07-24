import "server-only";
import { count, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { projects, resourceProgress, userAccess, users, type UserAccess } from "@/db/schema";

export type DashboardSummary = {
  projectCount: number;
  resourcesCompleted: number;
  access: UserAccess | null;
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
    if (!user) return { projectCount: 0, resourcesCompleted: 0, access: null };

    const [projectRow] = await db
      .select({ value: count() })
      .from(projects)
      .where(eq(projects.userId, user.id));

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
    };
  } catch (error) {
    console.error(
      `[dashboard-summary] Query failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
    return null;
  }
}
