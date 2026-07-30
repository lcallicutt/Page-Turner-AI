"use client";

import { AlertCircle, Check, Loader2, Lock } from "lucide-react";
import type { SaveStatus } from "@/hooks/use-autosave";

/**
 * Autosave state, in words.
 *
 * "Unsaved" and "error" are distinct on purpose: an author needs to know
 * the difference between "not written yet" and "we tried and could not".
 */
export function SaveIndicator({
  status,
  readOnly,
}: {
  status: SaveStatus;
  readOnly?: boolean;
}) {
  if (readOnly) {
    return (
      <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
        <Lock className="h-3.5 w-3.5" />
        Read-only
      </span>
    );
  }

  switch (status) {
    case "saving":
      return (
        <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Saving…
        </span>
      );
    case "saved":
      return (
        <span className="flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
          <Check className="h-3.5 w-3.5" />
          Saved
        </span>
      );
    case "unsaved":
      return <span className="text-muted-foreground text-sm">Unsaved changes</span>;
    case "error":
      return (
        <span className="text-destructive flex items-center gap-1.5 text-sm">
          <AlertCircle className="h-3.5 w-3.5" />
          Not saved
        </span>
      );
    default:
      return <span className="text-muted-foreground text-sm">Autosaves as you write</span>;
  }
}
