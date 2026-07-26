"use client";

import { DynamicListField } from "@/components/planning/dynamic-list-field";
import { Field } from "@/components/planning/field";
import { StepForm } from "@/components/planning/step-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  READER_EXPERIENCE_LEVELS,
  readerAvatarCompleteSchema,
} from "@/lib/validations/planning";

export type ReaderAvatarValues = {
  readerAgeRange: string;
  readerOccupation: string;
  readerExperienceLevel: string;
  readerBiggestChallenge: string;
  readerDesiredOutcome: string;
  readerCommonObjections: string[];
  readerFears: string[];
  readerMotivations: string[];
};

export function ReaderAvatarForm({
  projectId,
  initialValues,
}: {
  projectId: string;
  initialValues: ReaderAvatarValues;
}) {
  return (
    <StepForm
      projectId={projectId}
      step="reader-avatar"
      initialValues={initialValues}
      completeSchema={readerAvatarCompleteSchema}
    >
      {({ values, setValue, errors }) => (
        <>
          <p className="text-muted-foreground text-sm">
            Write about one specific person rather than a broad audience. The more real they
            feel, the easier every later decision becomes.
          </p>

          <Field
            id="readerAgeRange"
            label="Typical age range"
            helper="An approximate range is enough."
            error={errors.readerAgeRange}
          >
            {(props) => (
              <Input
                {...props}
                value={values.readerAgeRange}
                maxLength={500}
                placeholder="e.g. 30–45"
                onChange={(event) => setValue("readerAgeRange", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="readerOccupation"
            label="Occupation or life stage"
            helper="What is going on in their working or personal life right now?"
            error={errors.readerOccupation}
          >
            {(props) => (
              <Input
                {...props}
                value={values.readerOccupation}
                maxLength={500}
                placeholder="e.g. First-time manager at a small company"
                onChange={(event) => setValue("readerOccupation", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="readerExperienceLevel"
            label="Experience level"
            helper="This sets how much you need to explain from first principles."
            required
            error={errors.readerExperienceLevel}
          >
            {(props) => (
              <Select
                value={values.readerExperienceLevel || undefined}
                onValueChange={(value) => setValue("readerExperienceLevel", value)}
              >
                <SelectTrigger {...props} className="w-full">
                  <SelectValue placeholder="Choose an experience level" />
                </SelectTrigger>
                <SelectContent>
                  {READER_EXPERIENCE_LEVELS.map((level) => (
                    <SelectItem key={level.value} value={level.value}>
                      {level.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>

          <Field
            id="readerBiggestChallenge"
            label="Biggest challenge"
            helper="What is genuinely hard for them today — in their words, not yours."
            required
            error={errors.readerBiggestChallenge}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={5000}
                value={values.readerBiggestChallenge}
                onChange={(event) => setValue("readerBiggestChallenge", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="readerDesiredOutcome"
            label="Desired outcome"
            helper="What does success look like from where they are standing?"
            required
            error={errors.readerDesiredOutcome}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={5000}
                value={values.readerDesiredOutcome}
                onChange={(event) => setValue("readerDesiredOutcome", event.target.value)}
              />
            )}
          </Field>

          <DynamicListField
            id="readerCommonObjections"
            label="Common objections"
            helper="Reasons they might doubt this book will work for them."
            placeholder="e.g. I've tried systems like this before"
            values={values.readerCommonObjections}
            onChange={(next) => setValue("readerCommonObjections", next)}
          />

          <DynamicListField
            id="readerFears"
            label="Fears or concerns"
            helper="What are they quietly worried about?"
            placeholder="e.g. Looking incompetent in front of my team"
            values={values.readerFears}
            onChange={(next) => setValue("readerFears", next)}
          />

          <DynamicListField
            id="readerMotivations"
            label="Motivations"
            helper="What pulls them forward?"
            placeholder="e.g. Wanting more time with family"
            values={values.readerMotivations}
            onChange={(next) => setValue("readerMotivations", next)}
          />
        </>
      )}
    </StepForm>
  );
}
