"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteExportAction, regenerateExportAction } from "@/lib/actions/exports";

/**
 * Regenerate or delete one export.
 *
 * Regenerating creates a *new* file and leaves the old one alone: an
 * author who emailed a PDF to a proofreader must still be able to fetch
 * the exact file that person is reading.
 *
 * Deleting removes the file, not the record — history still shows the
 * export happened and what it checked. It never touches the manuscript.
 */
export function ExportActions({
  exportId,
  projectId,
  fileDeleted,
}: {
  exportId: string;
  projectId: string;
  fileDeleted: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<"regenerate" | "delete" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const regenerate = async () => {
    setBusy("regenerate");
    setError(null);
    const result = await regenerateExportAction({ exportId });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.data.blockedBy?.length) {
      setError(result.data.blockedBy.map((check) => check.message).join(" "));
      return;
    }
    router.push(`/dashboard/projects/${projectId}/exports/${result.data.exportId}`);
  };

  const remove = async () => {
    setBusy("delete");
    setError(null);
    const result = await deleteExportAction({ exportId });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={busy !== null} onClick={regenerate}>
          {busy === "regenerate" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          Generate a fresh copy
        </Button>

        {!fileDeleted ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" disabled={busy !== null}>
                <Trash2 className="mr-2 h-4 w-4" />
                Delete the file
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this file?</AlertDialogTitle>
                <AlertDialogDescription>
                  The file is removed and cannot be downloaded again. Your manuscript is not
                  affected, and this export stays in your history so you can see it happened.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep it</AlertDialogCancel>
                <AlertDialogAction onClick={remove}>Delete the file</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
