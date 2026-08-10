"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recordLaunchLifecycleAction } from "@/lib/actions/launch";

type LifecycleEvent =
  "book_live" | "launch_started" | "launch_day_completed" | "launch_completed";

/**
 * Lifecycle moments the author records — nothing here launches or
 * publishes anything. Only the next sensible steps for the current
 * status are offered.
 */
export function LifecycleButtons({
  projectId,
  launchStatus,
  bookLive,
}: {
  projectId: string;
  launchStatus: string;
  bookLive: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const record = async (event: LifecycleEvent) => {
    setBusy(event);
    setError(null);
    const result = await recordLaunchLifecycleAction({ projectId, event });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  const options: [LifecycleEvent, string][] = [];
  if (["not_started", "planning", "preparing", "ready"].includes(launchStatus)) {
    if (!bookLive) options.push(["book_live", "Record: book is live"]);
    options.push(["launch_started", "Record: launch started"]);
  } else if (launchStatus === "active") {
    options.push(["launch_day_completed", "Record: launch day completed"]);
  } else if (launchStatus === "post_launch") {
    options.push(["launch_completed", "Record: launch completed"]);
  }

  if (options.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        {launchStatus === "completed"
          ? "The launch is recorded as completed."
          : "No lifecycle step to record right now."}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {options.map(([event, label]) => (
          <Button
            key={event}
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => record(event)}
          >
            {busy === event ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {label}
          </Button>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">
        These record what you did, in your own timeline. Nothing is sent or published for you.
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
