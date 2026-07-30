"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { initializeManuscriptAction } from "@/lib/actions/manuscript";

/**
 * Starts the writing workspace.
 *
 * The button disables itself for the duration of the request. That is a
 * courtesy, not the guard: initialization is idempotent and transactional
 * server-side, so a double-click, a retry, or two open tabs all converge
 * on one workspace regardless of what the browser does.
 */
export function InitializeManuscriptButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setError(null);
    const result = await initializeManuscriptAction({ projectId });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <Button onClick={start} disabled={busy}>
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <PenLine className="mr-2 h-4 w-4" />
        )}
        Start writing
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
