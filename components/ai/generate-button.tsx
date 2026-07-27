"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Kicks off an AI generation by POSTing to one of the generation endpoints
 * and refreshing the route when the server is done. The server enforces
 * auth, ownership, usage limits, and duplicate suppression — this component
 * only reflects those outcomes.
 */
export function GenerateButton({
  endpoint,
  label,
  busyLabel = "Generating…",
  body,
  disabled = false,
  disabledReason,
  variant = "default",
  onSuccess,
}: {
  endpoint: string;
  label: string;
  busyLabel?: string;
  body?: unknown;
  disabled?: boolean;
  /** Shown under the button when it is disabled (e.g. limit reached). */
  disabledReason?: string;
  variant?: "default" | "outline" | "secondary";
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleClick() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? "AI generation failed. Please try again.");
        return;
      }
      onSuccess?.();
      router.refresh();
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant={variant}
        onClick={handleClick}
        disabled={disabled || pending}
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles className="size-4" aria-hidden="true" />
        )}
        {pending ? busyLabel : label}
      </Button>
      {disabled && disabledReason && (
        <p className="text-muted-foreground text-sm">{disabledReason}</p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
