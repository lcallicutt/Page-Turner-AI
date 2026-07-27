"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, History, Loader2 } from "lucide-react";

import { approveOutlineAction, restoreOutlineVersionAction } from "@/lib/actions/ai";
import { Button } from "@/components/ui/button";

/** Approve the current outline; server re-validates that one exists. */
export function ApproveOutlineButton({
  projectId,
  alreadyApproved,
}: {
  projectId: string;
  alreadyApproved: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleApprove() {
    setPending(true);
    setError(null);
    try {
      const result = await approveOutlineAction({ projectId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" onClick={handleApprove} disabled={pending || alreadyApproved}>
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="size-4" aria-hidden="true" />
        )}
        {alreadyApproved ? "Outline approved" : "Approve this outline"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

/** Restore an older version — copies it forward as a new current version. */
export function RestoreVersionButton({
  projectId,
  version,
}: {
  projectId: string;
  version: number;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleRestore() {
    setPending(true);
    setError(null);
    try {
      const result = await restoreOutlineVersionAction({ projectId, version });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleRestore}
        disabled={pending}
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <History className="size-4" aria-hidden="true" />
        )}
        Restore
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
