import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProjectWithPlan } from "@/lib/db/projects";
import { calculatePlanningProgress, getStepRequirements } from "@/lib/planning/progress";
import { isPlanningStepKey, type PlanningStepKey } from "@/lib/planning/steps";
import {
  toBookVisionValues,
  toChapterDrafts,
  toPositioningValues,
  toReaderAvatarValues,
  toWritingPlanValues,
} from "@/lib/planning/step-values";
import { WizardProgress } from "@/components/planning/wizard-progress";
import { BookVisionForm } from "@/components/planning/steps/book-vision-form";
import { ReaderAvatarForm } from "@/components/planning/steps/reader-avatar-form";
import { PositioningForm } from "@/components/planning/steps/positioning-form";
import { WritingPlanForm } from "@/components/planning/steps/writing-plan-form";
import { ChapterPlanner } from "@/components/planning/steps/chapter-planner";

export const metadata: Metadata = {
  title: "Book Plan",
};

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;
  const { step: requestedStep } = await searchParams;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  // Ownership is enforced by the query itself; a project belonging to someone
  // else is indistinguishable from one that does not exist.
  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) notFound();

  const { project, plan, chapters } = loaded;

  const step: PlanningStepKey = isPlanningStepKey(requestedStep)
    ? requestedStep
    : (project.currentStage as PlanningStepKey);

  const planningProgress = calculatePlanningProgress(plan, chapters);
  const completedSteps = getStepRequirements(plan, chapters);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 lg:flex-row">
      <div className="lg:w-64 lg:shrink-0">
        <div className="lg:sticky lg:top-24">
          <WizardProgress
            projectId={projectId}
            currentStep={step}
            completedSteps={completedSteps}
            planningProgress={planningProgress}
          />
        </div>
      </div>

      <div className="min-w-0 flex-1">
        {step === "book-vision" && (
          <BookVisionForm
            projectId={projectId}
            initialValues={toBookVisionValues(plan, project.title)}
          />
        )}
        {step === "reader-avatar" && (
          <ReaderAvatarForm projectId={projectId} initialValues={toReaderAvatarValues(plan)} />
        )}
        {step === "positioning" && (
          <PositioningForm projectId={projectId} initialValues={toPositioningValues(plan)} />
        )}
        {step === "writing-plan" && (
          <WritingPlanForm projectId={projectId} initialValues={toWritingPlanValues(plan)} />
        )}
        {step === "chapter-plan" && (
          <ChapterPlanner
            projectId={projectId}
            initialChapters={toChapterDrafts(chapters)}
            targetWordCount={plan?.targetWordCount ?? null}
          />
        )}
        {step === "plan-summary" && <SummaryRedirect projectId={projectId} />}
      </div>
    </div>
  );
}

/** The summary lives on its own route; keep ?step=plan-summary working. */
function SummaryRedirect({ projectId }: { projectId: string }) {
  return (
    <p className="text-muted-foreground">
      Your plan summary lives on its own page.{" "}
      <a
        href={`/dashboard/projects/${projectId}/summary`}
        className="text-foreground underline underline-offset-4"
      >
        Open the summary
      </a>
      .
    </p>
  );
}
