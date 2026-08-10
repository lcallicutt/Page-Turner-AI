"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { initializeTimelineAction } from "@/lib/actions/launch";

export function GenerateTimelineButton({
  projectId,
  regenerate,
}: {
  projectId: string;
  regenerate: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await initializeTimelineAction({ projectId });
          setBusy(false);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          router.refresh();
        }}
      >
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <CalendarRange className="mr-2 h-4 w-4" />
        )}
        {regenerate ? "Regenerate timeline" : "Generate timeline"}
      </Button>
      <p className="text-muted-foreground text-xs">
        {regenerate
          ? "Regeneration keeps your completed and skipped tasks exactly as they are, refreshes dates on open template tasks, and marks removed template tasks as outdated instead of deleting them. Your own custom tasks are never touched."
          : "Dates come from your launch date and time zone through a fixed stage table — nothing here is AI-derived."}
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
