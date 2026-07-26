"use client";

import Link from "next/link";
import { Check } from "lucide-react";

import { PLANNING_STEPS, type PlanningStepKey } from "@/lib/planning/steps";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

type WizardProgressProps = {
  projectId: string;
  currentStep: PlanningStepKey;
  completedSteps: Record<PlanningStepKey, boolean>;
  planningProgress: number;
};

/**
 * Step navigator plus overall planning percentage.
 *
 * Completion is conveyed by a check icon and the word "Completed" in the
 * accessible label, not by colour alone. On mobile the list collapses to a
 * compact "Step N of 6" summary.
 */
export function WizardProgress({
  projectId,
  currentStep,
  completedSteps,
  planningProgress,
}: WizardProgressProps) {
  const currentIndex = PLANNING_STEPS.findIndex((step) => step.key === currentStep);

  return (
    <nav aria-label="Planning steps" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium">
          Step {currentIndex + 1} of {PLANNING_STEPS.length}
          <span className="text-muted-foreground lg:hidden">
            {" "}
            — {PLANNING_STEPS[currentIndex]?.title}
          </span>
        </p>
        <p className="text-muted-foreground text-sm">{planningProgress}% of planning done</p>
      </div>

      <Progress
        value={planningProgress}
        aria-label={`Planning progress: ${planningProgress} percent complete`}
      />

      <ol className="hidden gap-1 lg:flex lg:flex-col">
        {PLANNING_STEPS.map((step, index) => {
          const isCurrent = step.key === currentStep;
          const isComplete = completedSteps[step.key];

          return (
            <li key={step.key}>
              <Link
                href={`/dashboard/projects/${projectId}/plan?step=${step.key}`}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex items-start gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                  isCurrent
                    ? "bg-accent text-accent-foreground font-medium"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs",
                    isComplete && "border-primary bg-primary text-primary-foreground",
                    isCurrent && !isComplete && "border-foreground",
                  )}
                  aria-hidden="true"
                >
                  {isComplete ? <Check className="size-3" /> : index + 1}
                </span>
                <span className="flex flex-col">
                  <span>{step.title}</span>
                  <span className="sr-only">
                    {isComplete ? "Completed" : isCurrent ? "Current step" : "Not started"}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
