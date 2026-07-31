"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { updateFindingAction } from "@/lib/actions/review";

type Status = "open" | "accepted" | "edited" | "resolved" | "dismissed";

/**
 * The four things an author can do with a finding.
 *
 * Every one of them is a note about a note — none of these buttons edits
 * the manuscript. "Accepted" and "edited" record that the author changed
 * the text themselves in the chapter editor; "dismissed" records that they
 * decided it was fine as written, which for deliberate repetition or a
 * personal anecdote is a perfectly good answer.
 */
export function FindingActions({
  findingId,
  status,
  chapterHref,
}: {
  findingId: string;
  status: Status;
  chapterHref: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<Status | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const set = async (next: Status) => {
    setBusy(next);
    setError(null);
    const result = await updateFindingAction({ findingId, status: next });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  const label = (target: Status, text: string) => (busy === target ? "Saving…" : text);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {chapterHref ? (
          <Button asChild size="sm" variant="outline">
            <a href={chapterHref}>Open the chapter</a>
          </Button>
        ) : null}
        {status === "open" ? (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() => set("edited")}
            >
              {busy === "edited" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {label("edited", "I fixed this")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => set("dismissed")}
            >
              {label("dismissed", "Not a problem")}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => set("open")}
          >
            {label("open", "Reopen")}
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
