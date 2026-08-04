import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { projects } from "@/db/schema";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import { findAcceptedPositioning } from "@/lib/db/ai";
import { findManuscript, listChapterSummaries } from "@/lib/db/manuscript";
import { calculateEditingState } from "@/lib/manuscript/editing-progress";
import { derivePublishingState } from "@/lib/publishing/publishing-service";
import { calculatePublishingCompletion } from "@/lib/publishing/readiness";
import { deriveLaunchState } from "@/lib/launch/launch-service";
import { calculateManuscriptStats, calculateWritingCompletion } from "@/lib/manuscript/stats";
import {
  calculateEditingCompletion,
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
  let editingCompletion = 0;
  if (manuscript) {
    const chapters = await listChapterSummaries(projectId, userId);
    writingCompletion = calculateWritingCompletion(
      calculateManuscriptStats(chapters, manuscript.targetWordCount),
    );
    // Editing progress is likewise derived from stored rows — findings,
    // matter, formatting, and export history — never from a client.
    editingCompletion = calculateEditingCompletion(
      await calculateEditingState(manuscript.id, projectId, userId),
    );
  }

  // Publishing progress, like everything else, is re-derived from rows.
  // Issues are skipped here: the sync needs the flags, not the warnings.
  const publishing = await derivePublishingState(projectId, userId, {
    withIssues: false,
  });
  const publishingCompletion = calculatePublishingCompletion(publishing.state);

  // Launch progress reuses the already-derived publishing state so the
  // sync never queries the same rows twice.
  const launch = await deriveLaunchState(projectId, userId, {
    withIssues: false,
    publishing,
  });

  const ai: AiProgressState = {
    positioningAccepted: accepted !== null,
    titleSelected: Boolean(loaded.project.selectedTitle),
    outlineStatus: loaded.project.outlineStatus,
    writingCompletion,
    editingCompletion,
    publishingCompletion,
    launchCompletion: launch.completion,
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
