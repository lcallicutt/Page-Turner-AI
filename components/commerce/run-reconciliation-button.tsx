"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminRunReconciliationAction } from "@/lib/actions/commerce";

/**
 * Starts a reconciliation run against the provider (limit 50 records).
 * Two-click confirm — a run makes real provider API calls.
 */
export function RunReconciliationButton() {
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    const result = await adminRunReconciliationAction({ limit: 50 });
    setBusy(false);
    setConfirming(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus(
      `Run ${result.data.status}: ${result.data.checked} checked, ${result.data.changed} changed.`,
    );
    router.refresh();
  };

  return (
    <div className="space-y-2">
      {!confirming ? (
        <Button
          disabled={busy}
          onClick={() => {
            setConfirming(true);
            setStatus(null);
            setError(null);
          }}
        >
          Run reconciliation
        </Button>
      ) : (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-muted-foreground text-sm">
            This compares up to 50 recent provider records against local state and repairs
            drift. Safe to repeat. Run now?
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy} onClick={run}>
              {busy ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Confirm run
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      <span aria-live="polite" className="text-muted-foreground block text-sm">
        {busy ? "Reconciliation running…" : (status ?? "")}
      </span>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
