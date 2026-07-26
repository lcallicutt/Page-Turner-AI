"use client";

import { AlertCircle, Check, CircleDashed, Loader2 } from "lucide-react";

import type { SaveStatus } from "@/hooks/use-autosave";
import { cn } from "@/lib/utils";

/**
 * Save-state indicator. Each state pairs an icon with wording, so status is
 * never communicated by colour alone. The live region announces changes to
 * screen readers without stealing focus.
 */
const STATES: Record<
  SaveStatus,
  { label: string; icon: React.ElementType; className: string }
> = {
  idle: { label: "All changes saved", icon: Check, className: "text-muted-foreground" },
  unsaved: { label: "Unsaved changes", icon: CircleDashed, className: "text-muted-foreground" },
  saving: { label: "Saving…", icon: Loader2, className: "text-muted-foreground" },
  saved: { label: "Saved", icon: Check, className: "text-muted-foreground" },
  error: {
    label: "Save failed — we'll retry as you type",
    icon: AlertCircle,
    className: "text-destructive",
  },
};

export function SaveStatusIndicator({
  status,
  className,
}: {
  status: SaveStatus;
  className?: string;
}) {
  const state = STATES[status];
  const Icon = state.icon;

  return (
    <p
      role="status"
      aria-live="polite"
      className={cn("flex items-center gap-1.5 text-sm", state.className, className)}
    >
      <Icon
        className={cn("size-4 shrink-0", status === "saving" && "animate-spin")}
        aria-hidden="true"
      />
      {state.label}
    </p>
  );
}
