"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminSyncProductAction } from "@/lib/actions/commerce";

/** Refreshes one product mapping's display snapshot from the provider. */
export function SyncProductButton({ internalKey }: { internalKey: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const sync = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    const result = await adminSyncProductAction({ internalKey });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus("Synced.");
    router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        aria-label={`Sync product mapping ${internalKey}`}
        onClick={sync}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        )}
        Sync
      </Button>
      <span aria-live="polite" className="text-muted-foreground text-xs">
        {busy ? "Syncing…" : (status ?? "")}
      </span>
      {error ? (
        <p role="alert" className="text-destructive w-full text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}
