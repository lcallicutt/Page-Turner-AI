import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { projects } from "@/db/schema";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import { findAcceptedPositioning } from "@/lib/db/ai";
import { findManuscript, listChapterSummaries } from "@/lib/db/manuscript";
import {
  calculateManuscriptStats,
  calculateWritingCompletion,
} from "@/lib/manuscript/stats";
import {
  calculatePlanningProgress,
  calculateProjectProgress,
  type AiProgressState,
} from "@/lib/planning/progress";
import { getStepIndex, type PlanningStepKey } from "@/lib/planning/steps";

/**
 * Recompute and persist a project's progress from its saved data.
 *
 * The single write path for `progress_percentage`: planning answers, the
 * accepted positioning, the selected title, and the outline status are all
 * read back from the database — progress is never accepted from a client.
 *
 * `furthestStage` only ever advances the recorded planning stage; editing
 * an earlier step never rewinds it.
 */
export async function syncProjectProgress(
  projectId: string,
  userId: string,
  furthestStage?: PlanningStepKey,
): Promise<{ planningProgress: number; projectProgress: number }> {
  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) return { planningProgress: 0, projectProgress: 0 };

  const accepted = await findAcceptedPositioning(projectId, userId);

  // Writing progress is recomputed from stored chapter rows on every sync,
  // so it reflects what is actually in the database rather than whatever a
  // client last claimed. Projects without a manuscript simply score zero.
  const manuscript = await findManuscript(projectId, userId);
  let writingCompletion = 0;
  if (manuscript) {
    const chapters = await listChapterSummaries(projectId, userId);
    writingCompletion = calculateWritingCompletion(
      calculateManuscriptStats(chapters, manuscript.targetWordCount),
    );
  }

  const ai: AiProgressState = {
    positioningAccepted: accepted !== null,
    titleSelected: Boolean(loaded.project.selectedTitle),
    outlineStatus: loaded.project.outlineStatus,
    writingCompletion,
  };

  const planningProgress = calculatePlanningProgress(loaded.plan, loaded.chapters);
  const projectProgress = calculateProjectProgress(loaded.plan, loaded.chapters, ai);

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
