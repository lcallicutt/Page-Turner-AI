"use client";

import { Field } from "@/components/planning/field";
import { StepForm } from "@/components/planning/step-form";
import { Textarea } from "@/components/ui/textarea";
import { positioningCompleteSchema } from "@/lib/validations/planning";

export type PositioningValues = {
  uniqueAngle: string;
  competingBooks: string;
  bookDifference: string;
  coreBookPromise: string;
  credibilityReason: string;
};

export function PositioningForm({
  projectId,
  initialValues,
}: {
  projectId: string;
  initialValues: PositioningValues;
}) {
  return (
    <StepForm
      projectId={projectId}
      step="positioning"
      initialValues={initialValues}
      completeSchema={positioningCompleteSchema}
    >
      {({ values, setValue, errors }) => (
        <>
          <Field
            id="uniqueAngle"
            label="What is your unique angle?"
            helper="What perspective, method, experience, or framework is distinctly yours?"
            required
            error={errors.uniqueAngle}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={4}
                maxLength={5000}
                value={values.uniqueAngle}
                onChange={(event) => setValue("uniqueAngle", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="competingBooks"
            label="Which books, courses, experts, or resources already address this topic?"
            helper="Avoid claiming the book has no competition — knowing the alternatives makes your positioning stronger."
            error={errors.competingBooks}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={4}
                maxLength={5000}
                value={values.competingBooks}
                onChange={(event) => setValue("competingBooks", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="bookDifference"
            label="What will make your book different?"
            helper="Explain the practical difference between your book and existing options."
            required
            error={errors.bookDifference}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={4}
                maxLength={5000}
                value={values.bookDifference}
                onChange={(event) => setValue("bookDifference", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="coreBookPromise"
            label="What is the core promise of the book?"
            helper="One sentence a reader could repeat to a friend."
            example="Example: A simple weekly review system that takes twenty minutes and actually sticks."
            required
            error={errors.coreBookPromise}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={5000}
                value={values.coreBookPromise}
                onChange={(event) => setValue("coreBookPromise", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="credibilityReason"
            label="Why should readers trust you to guide them?"
            helper="Lived experience counts as much as credentials."
            error={errors.credibilityReason}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={5000}
                value={values.credibilityReason}
                onChange={(event) => setValue("credibilityReason", event.target.value)}
              />
            )}
          </Field>
        </>
      )}
    </StepForm>
  );
}
