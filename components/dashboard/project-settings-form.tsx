"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Loader2 } from "lucide-react";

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
import { DeleteProjectDialog } from "@/components/dashboard/delete-project-dialog";
import { archiveProjectAction, updateProjectAction } from "@/lib/actions/projects";
import { BOOK_TYPES, updateProjectSchema } from "@/lib/validations/project";

export function ProjectSettingsForm({
  projectId,
  initialTitle,
  initialDescription,
  initialBookType,
  isArchived,
}: {
  projectId: string;
  initialTitle: string;
  initialDescription: string;
  initialBookType: string;
  isArchived: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = React.useState(initialTitle);
  const [description, setDescription] = React.useState(initialDescription);
  const [bookType, setBookType] = React.useState(initialBookType);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);
  const [showDelete, setShowDelete] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending) return;

    const parsed = updateProjectSchema.safeParse({
      projectId,
      title,
      internalDescription: description,
      bookType,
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
    setSavedMessage(null);
    setIsPending(true);

    const result = await updateProjectAction(parsed.data);
    setIsPending(false);

    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setSavedMessage("Your changes have been saved.");
    router.refresh();
  };

  const handleArchive = async () => {
    setIsPending(true);
    const result = await archiveProjectAction({ projectId });
    setIsPending(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Project details</h2>
          </CardTitle>
          <CardDescription>
            These settings are private to you and don&apos;t change your book plan.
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
            {savedMessage && (
              <p role="status" className="text-sm font-medium">
                {savedMessage}
              </p>
            )}

            <Field id="title" label="Project title" required error={errors.title}>
              {(props) => (
                <Input
                  {...props}
                  value={title}
                  maxLength={200}
                  onChange={(event) => setTitle(event.target.value)}
                />
              )}
            </Field>

            <Field
              id="internalDescription"
              label="Internal description"
              helper="A private note to yourself."
              error={errors.internalDescription}
            >
              {(props) => (
                <Textarea
                  {...props}
                  rows={3}
                  maxLength={2000}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              )}
            </Field>

            <Field id="bookType" label="Book type" required error={errors.bookType}>
              {(props) => (
                <Select value={bookType} onValueChange={setBookType}>
                  <SelectTrigger {...props} className="w-full">
                    <SelectValue />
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

            <Button type="submit" disabled={isPending} className="self-start">
              {isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Save changes
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">{isArchived ? "Restore project" : "Archive project"}</h2>
          </CardTitle>
          <CardDescription>
            {isArchived
              ? "Restoring puts this project back in your active list."
              : "Archiving hides this project from your active list without deleting anything. You can restore it at any time."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={handleArchive} disabled={isPending}>
            {isArchived ? (
              <ArchiveRestore className="size-4" aria-hidden="true" />
            ) : (
              <Archive className="size-4" aria-hidden="true" />
            )}
            {isArchived ? "Restore project" : "Archive project"}
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Delete project</h2>
          </CardTitle>
          <CardDescription>
            Permanently deletes this project, its book plan, and all planned chapters. This
            cannot be undone — archive it instead if you might want it back.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={() => setShowDelete(true)}>
            Delete this project
          </Button>
        </CardContent>
      </Card>

      <DeleteProjectDialog
        projectId={projectId}
        title={initialTitle}
        open={showDelete}
        onOpenChange={setShowDelete}
        onDeleted={() => router.push("/dashboard/projects")}
      />
    </div>
  );
}
