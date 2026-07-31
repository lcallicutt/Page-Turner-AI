"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, PenLine } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { applyFindingAction } from "@/lib/actions/review";

/**
 * Apply a finding's suggested change to the chapter.
 *
 * Nothing is ever applied automatically — this component exists so that
 * when the author decides a suggestion is right, acting on it is one
 * press instead of a copy-paste trip through the editor. The textarea is
 * editable, so "almost right" is one keystroke away from applied, and an
 * edited application is recorded as `edited` rather than `accepted`.
 *
 * The server re-verifies everything: the quoted passage must still be in
 * the chapter verbatim, the chapter is version-snapshotted first, and an
 * approved chapter returns to draft.
 */
export function ApplySuggestion({
  findingId,
  suggestedText,
}: {
  findingId: string;
  suggestedText: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [replacement, setReplacement] = React.useState(suggestedText);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const apply = async () => {
    setBusy(true);
    setError(null);
    const result = await applyFindingAction({ findingId, replacement });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  if (!open) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={apply} disabled={busy}>
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Check className="mr-2 h-4 w-4" />
          )}
          Apply this suggestion
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(true)}>
          <PenLine className="mr-2 h-4 w-4" />
          Edit before applying
        </Button>
        {error ? (
          <p role="alert" className="text-destructive w-full text-sm">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={`apply-${findingId}`}>Your version</Label>
      <Textarea
        id={`apply-${findingId}`}
        rows={4}
        maxLength={2400}
        value={replacement}
        onChange={(event) => setReplacement(event.target.value)}
      />
      <p className="text-muted-foreground text-xs">
        Replaces the quoted passage only. The chapter is snapshotted first, and an approved
        chapter goes back to draft.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={apply} disabled={busy || replacement.trim().length === 0}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Apply to the chapter
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
