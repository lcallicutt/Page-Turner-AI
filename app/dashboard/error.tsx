"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Only the digest is logged — planning content and error details never
    // reach the console.
    console.error(`[dashboard-error] digest=${error.digest ?? "none"}`);
  }, [error]);

  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center" role="alert">
      <h1 className="text-2xl font-bold tracking-tight">Something went wrong</h1>
      <p className="text-muted-foreground max-w-md">
        We couldn&apos;t load this part of your dashboard. Your saved work is safe — try again
        in a moment.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
