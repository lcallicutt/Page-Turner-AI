"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log only safe metadata — never dump the full error object to the
    // console in production, since messages can contain sensitive context.
    console.error(`[app-error] digest=${error.digest ?? "none"}`);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-3xl font-bold tracking-tight">Something went wrong</h1>
      <p className="text-muted-foreground max-w-md">
        An unexpected error occurred. Please try again — if the problem persists, contact
        support.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
