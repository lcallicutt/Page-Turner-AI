"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { approveChapterAction, reopenChapterAction } from "@/lib/actions/manuscript";

/**
 * Approve a chapter, or reopen an approved one.
 *
 * `canApprove` only disables the button; the server refuses an empty
 * chapter regardless. The UI is the convenience, not the rule.
 */
export function ChapterReviewActions({
  chapterId,
  projectId,
  isApproved,
  canApprove,
}: {
  chapterId: string;
  projectId: string;
  isApproved: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const run = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    const result = approve
      ? await approveChapterAction({ chapterId })
      : await reopenChapterAction({ chapterId });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-2 rounded-lg border p-4">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {isApproved ? (
        <>
          <p className="text-sm text-muted-foreground">
            This chapter is approved and locked for editing. Reopen it to make changes — your
            history is kept either way.
          </p>
          <Button onClick={() => run(false)} disabled={busy} variant="outline">
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Unlock className="mr-2 h-4 w-4" />
            )}
            Reopen for editing
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Approving locks the chapter so it can&apos;t be edited or overwritten by accident.
            You can reopen it any time.
          </p>
          <Button onClick={() => run(true)} disabled={busy || !canApprove}>
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Check className="mr-2 h-4 w-4" />
            )}
            Approve this chapter
          </Button>
          {!canApprove ? (
            <p className="text-sm text-muted-foreground">
              Write the chapter before approving it.
            </p>
          ) : null}
        </>
      )}

      <p className="pt-1 text-xs text-muted-foreground">
        <a
          href={`/dashboard/projects/${projectId}/manuscript`}
          className="underline underline-offset-4"
        >
          Back to all chapters
        </a>
      </p>
    </div>
  );
}
