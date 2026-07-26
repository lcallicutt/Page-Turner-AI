"use client";

import { Field } from "@/components/planning/field";
import { StepForm } from "@/components/planning/step-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { bookVisionCompleteSchema } from "@/lib/validations/planning";

export type BookVisionValues = {
  workingTitle: string;
  whyWriting: string;
  readerTransformation: string;
  primaryProblem: string;
  desiredReaderAction: string;
  personalConnection: string;
};

export function BookVisionForm({
  projectId,
  initialValues,
}: {
  projectId: string;
  initialValues: BookVisionValues;
}) {
  return (
    <StepForm
      projectId={projectId}
      step="book-vision"
      initialValues={initialValues}
      completeSchema={bookVisionCompleteSchema}
    >
      {({ values, setValue, errors }) => (
        <>
          <Field
            id="workingTitle"
            label="Working title"
            helper="A placeholder is fine — you can refine it later. This also names your project."
            required
            error={errors.workingTitle}
          >
            {(props) => (
              <Input
                {...props}
                value={values.workingTitle}
                maxLength={200}
                onChange={(event) => setValue("workingTitle", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="whyWriting"
            label="Why are you writing this book?"
            helper="Describe what motivated you to create this book."
            example="Example: I keep answering the same questions in client calls and want one place to point people to."
            required
            error={errors.whyWriting}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={4}
                maxLength={5000}
                value={values.whyWriting}
                onChange={(event) => setValue("whyWriting", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="readerTransformation"
            label="What transformation should readers experience?"
            helper="Focus on the change the reader should experience, not the topics you'll cover."
            example="Example: They move from avoiding their finances to running a simple monthly review with confidence."
            required
            error={errors.readerTransformation}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={4}
                maxLength={5000}
                value={values.readerTransformation}
                onChange={(event) => setValue("readerTransformation", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="primaryProblem"
            label="What main problem will the book solve?"
            helper="Name one main problem rather than several unrelated problems."
            required
            error={errors.primaryProblem}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={5000}
                value={values.primaryProblem}
                onChange={(event) => setValue("primaryProblem", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="desiredReaderAction"
            label="What should readers be able to do after finishing?"
            helper="A concrete action makes your chapters much easier to plan."
            error={errors.desiredReaderAction}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={5000}
                value={values.desiredReaderAction}
                onChange={(event) => setValue("desiredReaderAction", event.target.value)}
              />
            )}
          </Field>

          <Field
            id="personalConnection"
            label="What personal or professional connection do you have to this topic?"
            helper="This becomes the foundation of your credibility later in the plan."
            error={errors.personalConnection}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={5000}
                value={values.personalConnection}
                onChange={(event) => setValue("personalConnection", event.target.value)}
              />
            )}
          </Field>
        </>
      )}
    </StepForm>
  );
}
