"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminRetryEventAction } from "@/lib/actions/commerce";

/** Replays one stored webhook event through the processors. */
export function RetryEventButton({
  eventId,
  eventLabel,
}: {
  eventId: string;
  /** Provider event id, for the accessible label only. */
  eventLabel: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const retry = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    const result = await adminRetryEventAction({ eventId });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus(`Retried — result: ${result.data.status}.`);
    router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        aria-label={`Retry event ${eventLabel}`}
        onClick={retry}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        Retry
      </Button>
      <span aria-live="polite" className="text-muted-foreground text-xs">
        {busy ? "Retrying…" : (status ?? "")}
      </span>
      {error ? (
        <p role="alert" className="text-destructive w-full text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}
