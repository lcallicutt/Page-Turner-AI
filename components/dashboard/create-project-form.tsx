"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";

import { ErrorSummary, Field } from "@/components/planning/field";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createProjectAction } from "@/lib/actions/projects";
import { BOOK_TYPES, createProjectSchema } from "@/lib/validations/project";

export function CreateProjectForm() {
  const router = useRouter();
  const [title, setTitle] = React.useState("");
  const [internalDescription, setInternalDescription] = React.useState("");
  const [bookType, setBookType] = React.useState<string>("nonfiction-ebook");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  // A single in-flight flag guards against double submission — the button is
  // disabled and the action cannot be re-entered while a create is pending.
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    const parsed = createProjectSchema.safeParse({
      title,
      internalDescription,
      bookType,
      status: "planning",
    });

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fieldErrors[key] ??= issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    setFormError(null);
    setIsSubmitting(true);

    const result = await createProjectAction(parsed.data);
    if (!result.ok) {
      setFormError(result.error);
      setIsSubmitting(false);
      return;
    }

    // Stay disabled through the navigation so a second submit is impossible.
    router.push(`/dashboard/projects/${result.data.projectId}/plan?step=book-vision`);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h1 className="text-xl font-semibold">Create a new book project</h1>
        </CardTitle>
        <CardDescription>
          Start with a working title — you can change everything later.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
          <ErrorSummary errors={errors} />

          {formError && (
            <div
              role="alert"
              className="border-destructive/50 bg-destructive/5 rounded-md border p-4"
            >
              <p className="text-destructive text-sm font-medium">{formError}</p>
            </div>
          )}

          <Field
            id="title"
            label="Working project title"
            helper="This names your project in the dashboard. A rough idea is fine."
            required
            error={errors.title}
          >
            {(props) => (
              <Input
                {...props}
                value={title}
                maxLength={200}
                autoFocus
                onChange={(event) => setTitle(event.target.value)}
              />
            )}
          </Field>

          <Field
            id="bookType"
            label="Book type"
            helper="This shapes the guidance you'll see as you plan."
            required
            error={errors.bookType}
          >
            {(props) => (
              <Select value={bookType} onValueChange={setBookType}>
                <SelectTrigger {...props} className="w-full">
                  <SelectValue placeholder="Choose a book type" />
                </SelectTrigger>
                <SelectContent>
                  {BOOK_TYPES.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>

          <Field
            id="internalDescription"
            label="Internal description"
            helper="A private note to yourself. Readers never see this."
            error={errors.internalDescription}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                maxLength={2000}
                value={internalDescription}
                onChange={(event) => setInternalDescription(event.target.value)}
              />
            )}
          </Field>

          <p className="text-muted-foreground text-sm">
            Your project starts in the <span className="font-medium">Planning</span> stage.
          </p>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {isSubmitting ? "Creating…" : "Create and start planning"}
            </Button>
            <Button type="button" variant="ghost" asChild disabled={isSubmitting}>
              <Link href="/dashboard/projects">Cancel</Link>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
