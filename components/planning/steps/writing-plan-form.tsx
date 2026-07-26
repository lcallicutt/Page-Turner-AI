"use client";

import { Info } from "lucide-react";

import { Field } from "@/components/planning/field";
import { StepForm } from "@/components/planning/step-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { calculateWritingPlan, WORD_COUNT_PRESETS } from "@/lib/planning/writing-plan";
import { WRITING_TIMES, writingPlanCompleteSchema } from "@/lib/validations/planning";

export type WritingPlanValues = {
  targetWordCount: number | null;
  dailyWordGoal: number | null;
  weeklyWritingDays: number | null;
  plannedStartDate: string;
  targetCompletionDate: string;
  preferredWritingTime: string;
};

function toNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Transparent read-out of what the entered numbers imply. */
function ScheduleEstimate({ values }: { values: WritingPlanValues }) {
  const estimate = calculateWritingPlan({
    targetWordCount: values.targetWordCount,
    dailyWordGoal: values.dailyWordGoal,
    weeklyWritingDays: values.weeklyWritingDays,
    plannedStartDate: values.plannedStartDate || null,
    targetCompletionDate: values.targetCompletionDate || null,
  });

  if (!estimate.estimatedWritingDays) return null;

  return (
    <div className="bg-muted/50 flex flex-col gap-2 rounded-lg border p-4" aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Info className="size-4" aria-hidden="true" />
        What your numbers imply
      </p>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div className="flex justify-between gap-4 sm:justify-start">
          <dt className="text-muted-foreground">Writing days needed</dt>
          <dd className="font-medium">{estimate.estimatedWritingDays}</dd>
        </div>
        {estimate.estimatedWeeklyWords !== null && (
          <div className="flex justify-between gap-4 sm:justify-start">
            <dt className="text-muted-foreground">Words per week</dt>
            <dd className="font-medium">{estimate.estimatedWeeklyWords.toLocaleString()}</dd>
          </div>
        )}
        {estimate.estimatedCalendarDays !== null && (
          <div className="flex justify-between gap-4 sm:justify-start">
            <dt className="text-muted-foreground">Calendar days needed</dt>
            <dd className="font-medium">{estimate.estimatedCalendarDays}</dd>
          </div>
        )}
        {estimate.availableCalendarDays !== null && (
          <div className="flex justify-between gap-4 sm:justify-start">
            <dt className="text-muted-foreground">Days available</dt>
            <dd className="font-medium">{estimate.availableCalendarDays}</dd>
          </div>
        )}
      </dl>

      {estimate.fitsSchedule === true && (
        <p className="text-sm">
          Your dates leave enough room for this pace. Plans still need real writing time — treat
          this as a guide, not a guarantee.
        </p>
      )}
      {estimate.fitsSchedule === false && (
        <p className="text-sm">
          This pace needs more days than your dates allow.
          {estimate.suggestedDailyWordGoal
            ? ` Writing about ${estimate.suggestedDailyWordGoal.toLocaleString()} words per writing day would fit — or move your completion date.`
            : " Consider extending your completion date."}
        </p>
      )}
    </div>
  );
}

export function WritingPlanForm({
  projectId,
  initialValues,
}: {
  projectId: string;
  initialValues: WritingPlanValues;
}) {
  return (
    <StepForm
      projectId={projectId}
      step="writing-plan"
      initialValues={initialValues}
      completeSchema={writingPlanCompleteSchema}
    >
      {({ values, setValue, errors }) => (
        <>
          <Field
            id="targetWordCount"
            label="Target total word count"
            helper="Most first ebooks land between 10,000 and 30,000 words."
            required
            error={errors.targetWordCount}
          >
            {(props) => (
              <div className="flex flex-col gap-3">
                <Input
                  {...props}
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={values.targetWordCount ?? ""}
                  onChange={(event) =>
                    setValue("targetWordCount", toNumber(event.target.value))
                  }
                />
                <div className="flex flex-wrap gap-2">
                  {WORD_COUNT_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant={values.targetWordCount === preset ? "default" : "outline"}
                      size="sm"
                      onClick={() => setValue("targetWordCount", preset)}
                    >
                      {preset.toLocaleString()} words
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </Field>

          <Field
            id="dailyWordGoal"
            label="Daily word goal"
            helper="A goal you can hit on a busy day beats one you can hit on a perfect day."
            required
            error={errors.dailyWordGoal}
          >
            {(props) => (
              <Input
                {...props}
                type="number"
                min={1}
                inputMode="numeric"
                value={values.dailyWordGoal ?? ""}
                onChange={(event) => setValue("dailyWordGoal", toNumber(event.target.value))}
              />
            )}
          </Field>

          <Field
            id="weeklyWritingDays"
            label="Writing days per week"
            helper="Between 1 and 7. Rest days are part of a sustainable plan."
            required
            error={errors.weeklyWritingDays}
          >
            {(props) => (
              <Input
                {...props}
                type="number"
                min={1}
                max={7}
                inputMode="numeric"
                value={values.weeklyWritingDays ?? ""}
                onChange={(event) =>
                  setValue("weeklyWritingDays", toNumber(event.target.value))
                }
              />
            )}
          </Field>

          <Field
            id="plannedStartDate"
            label="Planned start date"
            error={errors.plannedStartDate}
          >
            {(props) => (
              <Input
                {...props}
                type="date"
                value={values.plannedStartDate}
                onChange={(event) => setValue("plannedStartDate", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="targetCompletionDate"
            label="Target completion date"
            error={errors.targetCompletionDate}
          >
            {(props) => (
              <Input
                {...props}
                type="date"
                value={values.targetCompletionDate}
                onChange={(event) => setValue("targetCompletionDate", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="preferredWritingTime"
            label="Preferred writing time"
            helper="Naming a time makes the habit easier to protect."
            error={errors.preferredWritingTime}
          >
            {(props) => (
              <Select
                value={values.preferredWritingTime || undefined}
                onValueChange={(value) => setValue("preferredWritingTime", value)}
              >
                <SelectTrigger {...props} className="w-full">
                  <SelectValue placeholder="Choose a time of day" />
                </SelectTrigger>
                <SelectContent>
                  {WRITING_TIMES.map((time) => (
                    <SelectItem key={time.value} value={time.value}>
                      {time.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>

          <ScheduleEstimate values={values} />
        </>
      )}
    </StepForm>
  );
}
