"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteProjectAction } from "@/lib/actions/projects";

/**
 * Destructive confirmation. The user must type the exact project title, and
 * the server re-checks that match against the owned row before deleting —
 * the client's copy of the title is never the source of truth.
 */
export function DeleteProjectDialog({
  projectId,
  title,
  open,
  onOpenChange,
  onDeleted,
}: {
  projectId: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const [confirmation, setConfirmation] = React.useState("");
  const [isPending, setIsPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setConfirmation("");
      setError(null);
    }
  }, [open]);

  const handleDelete = async () => {
    if (isPending) return;
    setIsPending(true);
    setError(null);
    const result = await deleteProjectAction({ projectId, confirmationTitle: confirmation });
    setIsPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onOpenChange(false);
    onDeleted();
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{title}”?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2">
              <p>
                This permanently deletes the project, its book plan, and all of its planned
                chapters. This cannot be undone.
              </p>
              <p>
                If you might want this work back later, archive it instead — archiving hides the
                project without deleting anything.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex flex-col gap-2">
          <Label htmlFor="delete-confirmation">
            Type <span className="font-semibold">{title}</span> to confirm
          </Label>
          <Input
            id="delete-confirmation"
            value={confirmation}
            autoComplete="off"
            onChange={(event) => setConfirmation(event.target.value)}
            aria-describedby={error ? "delete-error" : undefined}
            aria-invalid={error ? true : undefined}
          />
          {error && (
            <p id="delete-error" role="alert" className="text-destructive text-sm font-medium">
              {error}
            </p>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={isPending || confirmation.trim() !== title.trim()}
          >
            {isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Delete permanently
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
