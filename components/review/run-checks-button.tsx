"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runDeterministicChecksAction } from "@/lib/actions/review";

/**
 * Runs the deterministic manuscript checks.
 *
 * These checks are local and instant — no provider call, no usage charge —
 * so the button says so rather than implying an AI review is happening.
 * Re-running is safe: the server replaces the previous deterministic
 * findings in a transaction and preserves anything the author dismissed.
 */
export function RunChecksButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{
    findingCount: number;
    blocking: number;
  } | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    const outcome = await runDeterministicChecksAction({ projectId });
    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setResult(outcome.data);
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <Button onClick={run} disabled={busy}>
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <ScanSearch className="mr-2 h-4 w-4" />
        )}
        {busy ? "Checking…" : "Run checks"}
      </Button>
      <p className="text-muted-foreground text-xs">
        Instant, on your device&apos;s behalf — no AI credits used.
      </p>
      {/* Announced politely so the outcome reaches a screen reader without
          stealing focus from wherever the author already is. */}
      <p aria-live="polite" className="text-sm">
        {result
          ? result.findingCount === 0
            ? "No issues found."
            : `Found ${result.findingCount} thing${result.findingCount === 1 ? "" : "s"} to look at${
                result.blocking > 0 ? `, ${result.blocking} blocking` : ""
              }.`
          : ""}
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
