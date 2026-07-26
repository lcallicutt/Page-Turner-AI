"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ErrorSummary } from "@/components/planning/field";
import { SaveStatusIndicator } from "@/components/planning/save-status";
import { useAutosave } from "@/hooks/use-autosave";
import { recordStepCompletedAction, savePlanningStepAction } from "@/lib/actions/planning";
import {
  getNextStep,
  getPreviousStep,
  getStep,
  type PlanningStepKey,
} from "@/lib/planning/steps";

type StepFormProps<T extends Record<string, unknown>> = {
  projectId: string;
  step: Exclude<PlanningStepKey, "chapter-plan" | "plan-summary">;
  initialValues: T;
  /** Schema describing "this section is finished" — checked on continue. */
  completeSchema: z.ZodType<unknown>;
  children: (helpers: {
    values: T;
    setValue: <K extends keyof T>(key: K, value: T[K]) => void;
    errors: Record<string, string>;
  }) => React.ReactNode;
};

/**
 * Shared shell for the four text-based planning steps.
 *
 * Autosave persists partial answers continuously; required-field validation
 * runs only when the user tries to continue, so an unfinished answer is never
 * treated as an error while they are still typing.
 */
export function StepForm<T extends Record<string, unknown>>({
  projectId,
  step,
  initialValues,
  completeSchema,
  children,
}: StepFormProps<T>) {
  const router = useRouter();
  const [values, setValues] = React.useState<T>(initialValues);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [isNavigating, setIsNavigating] = React.useState(false);

  const meta = getStep(step);
  const previousStep = getPreviousStep(step);
  const nextStep = getNextStep(step);

  const setValue = React.useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
  }, []);

  const save = React.useCallback(
    async (next: T) => {
      const result = await savePlanningStepAction({ step, projectId, values: next });
      return result.ok;
    },
    [projectId, step],
  );

  const { status, hasUnsavedChanges, saveNow } = useAutosave({ values, onSave: save });

  const validate = () => {
    const result = completeSchema.safeParse(values);
    if (result.success) {
      setErrors({});
      return true;
    }
    const fieldErrors: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= issue.message;
    }
    setErrors(fieldErrors);
    return false;
  };

  const handleContinue = async () => {
    if (!validate()) return;
    setIsNavigating(true);
    const saved = await saveNow();
    if (!saved) {
      setIsNavigating(false);
      return;
    }
    // The step's required answers are present and persisted, so this is the
    // point at which it is genuinely complete.
    void recordStepCompletedAction({ projectId, step });
    router.push(
      nextStep
        ? `/dashboard/projects/${projectId}/plan?step=${nextStep}`
        : `/dashboard/projects/${projectId}/summary`,
    );
  };

  const handleSaveAndExit = async () => {
    setIsNavigating(true);
    const saved = await saveNow();
    if (!saved) {
      setIsNavigating(false);
      return;
    }
    router.push("/dashboard/projects");
  };

  const handleBack = async () => {
    if (!previousStep) return;
    setIsNavigating(true);
    // Going back keeps whatever has been written, even if incomplete — but a
    // failed save must not look like a successful one, so stay put and let
    // the error state show.
    const saved = await saveNow();
    if (!saved) {
      setIsNavigating(false);
      return;
    }
    router.push(`/dashboard/projects/${projectId}/plan?step=${previousStep}`);
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h1 className="text-xl font-semibold">{meta.title}</h1>
          </CardTitle>
          <CardDescription>{meta.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-8">
          <ErrorSummary errors={errors} />
          {children({ values, setValue, errors })}
        </CardContent>
      </Card>

      <div className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky bottom-0 flex flex-col gap-3 border-t py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <SaveStatusIndicator status={status} />
        <div className="flex flex-wrap gap-2">
          {previousStep && (
            <Button variant="ghost" onClick={handleBack} disabled={isNavigating}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back
            </Button>
          )}
          <Button variant="outline" onClick={handleSaveAndExit} disabled={isNavigating}>
            Save &amp; exit
          </Button>
          <Button onClick={handleContinue} disabled={isNavigating}>
            Save &amp; continue
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {hasUnsavedChanges && (
        <p className="sr-only" role="status">
          You have unsaved changes.
        </p>
      )}
    </div>
  );
}
