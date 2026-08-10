"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { claimPurchaseAction } from "@/lib/actions/commerce";

/**
 * Connects one claimable purchase to the signed-in account. The server
 * re-verifies the email match; this button only names the purchase id.
 */
export function ClaimButton({
  purchaseId,
  purchaseLabel,
}: {
  purchaseId: string;
  /** Human name of the purchase, for the accessible label. */
  purchaseLabel: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [claimed, setClaimed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const claim = async () => {
    setBusy(true);
    setError(null);
    const result = await claimPurchaseAction({ purchaseId });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setClaimed(true);
    router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        disabled={busy || claimed}
        aria-label={`Connect purchase: ${purchaseLabel}`}
        onClick={claim}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {claimed ? "Connected" : "Connect to my account"}
      </Button>
      <span aria-live="polite" className="text-muted-foreground text-xs">
        {busy ? "Connecting…" : claimed ? "Purchase connected." : ""}
      </span>
      {error ? (
        <p role="alert" className="text-destructive w-full text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
