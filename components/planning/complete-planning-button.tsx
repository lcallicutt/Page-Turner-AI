"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { completePlanningAction } from "@/lib/actions/planning";

export function CompletePlanningButton({
  projectId,
  canComplete,
  isComplete,
}: {
  projectId: string;
  canComplete: boolean;
  isComplete: boolean;
}) {
  const router = useRouter();
  const [isPending, setIsPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [justCompleted, setJustCompleted] = React.useState(false);

  if (isComplete || justCompleted) {
    return (
      <div className="border-primary/40 bg-primary/5 flex flex-col gap-3 rounded-lg border p-4">
        <p className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="text-primary size-5" aria-hidden="true" />
          Your book plan is complete
        </p>
        <p className="text-muted-foreground text-sm">
          You can still edit any section — your plan stays marked complete.
        </p>
        <Button
          variant="outline"
          onClick={() => router.push("/dashboard")}
          className="self-start"
        >
          Return to dashboard
        </Button>
      </div>
    );
  }

  const handleComplete = async () => {
    setIsPending(true);
    setError(null);
    const result = await completePlanningAction({ projectId });
    if (!result.ok) {
      setError(result.error);
      setIsPending(false);
      return;
    }
    setJustCompleted(true);
    setIsPending(false);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div
          role="alert"
          className="border-destructive/50 bg-destructive/5 rounded-md border p-4"
        >
          <p className="text-destructive text-sm font-medium">{error}</p>
        </div>
      )}
      {!canComplete && (
        <p className="text-muted-foreground text-sm">
          Finish the required answers in each section above to mark your plan complete.
        </p>
      )}
      <Button
        onClick={handleComplete}
        disabled={!canComplete || isPending}
        className="self-start"
      >
        {isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        Mark planning complete
      </Button>
    </div>
  );
}
