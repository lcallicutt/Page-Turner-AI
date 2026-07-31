"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  updateAuthorCentralTaskAction,
  updateChecklistItemAction,
} from "@/lib/actions/publishing";

type Status =
  | "not_started"
  | "in_progress"
  | "completed"
  | "skipped"
  | "blocked"
  | "needs_recheck";

export interface TaskView {
  id: string;
  title: string;
  description?: string | null;
  status: Status;
  requiredLevel?: "required" | "recommended" | "optional" | "conditional";
  evidenceUrl?: string | null;
  evidenceNote?: string | null;
}

const STATUS_LABELS: Record<Status, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Done",
  skipped: "Skipped",
  blocked: "Blocked",
  needs_recheck: "Needs recheck",
};

/**
 * The interactive task list used by the KDP checklist and Author
 * Central. Every status change saves immediately with a visible saving
 * state; evidence (a note and a link) is optional and never required to
 * complete anything. A skipped required item stays visibly skipped —
 * the readiness model does not count it.
 */
export function TaskList({
  items,
  kind,
}: {
  items: TaskView[];
  kind: "checklist" | "author-central";
}) {
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [note, setNote] = React.useState("");
  const [url, setUrl] = React.useState("");

  const update = async (item: TaskView, status: Status, withEvidence = false) => {
    setBusyId(item.id);
    setError(null);
    const payload = withEvidence
      ? { status, evidenceNote: note || null, evidenceUrl: url || null }
      : { status };
    const result =
      kind === "checklist"
        ? await updateChecklistItemAction({ itemId: item.id, ...payload })
        : await updateAuthorCentralTaskAction({
            taskId: item.id,
            status,
            ...(withEvidence ? { notes: note || null, externalUrl: url || null } : {}),
          });
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpenId(null);
    router.refresh();
  };

  return (
    <ul className="space-y-2">
      {error ? (
        <li role="alert" className="text-destructive text-sm">
          {error}
        </li>
      ) : null}
      {items.map((item) => (
        <li key={item.id} className="rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`min-w-0 flex-1 text-sm font-medium ${item.status === "completed" ? "text-muted-foreground line-through" : ""}`}
            >
              {item.title}
            </span>
            {item.requiredLevel && item.requiredLevel !== "recommended" ? (
              <Badge variant={item.requiredLevel === "required" ? "default" : "outline"}>
                {item.requiredLevel}
              </Badge>
            ) : null}
            <Badge variant={item.status === "completed" ? "secondary" : "outline"}>
              {busyId === item.id ? "Saving…" : STATUS_LABELS[item.status]}
            </Badge>
          </div>
          {item.description ? (
            <p className="text-muted-foreground mt-1 text-xs">{item.description}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-1">
            {item.status !== "completed" ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busyId !== null}
                onClick={() => update(item, "completed")}
              >
                Mark done
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                disabled={busyId !== null}
                onClick={() => update(item, "not_started")}
              >
                Reopen
              </Button>
            )}
            {item.status !== "completed" && item.status !== "skipped" ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId !== null}
                  onClick={() => update(item, "in_progress")}
                >
                  In progress
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId !== null}
                  onClick={() => update(item, "skipped")}
                >
                  Skip
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              disabled={busyId !== null}
              onClick={() => {
                setOpenId(openId === item.id ? null : item.id);
                setNote(item.evidenceNote ?? "");
                setUrl(item.evidenceUrl ?? "");
              }}
            >
              {openId === item.id ? "Close" : "Add a note"}
            </Button>
          </div>
          {openId === item.id ? (
            <div className="mt-2 space-y-2">
              <Textarea
                aria-label={`Note for ${item.title}`}
                rows={2}
                maxLength={2000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="What you did, for your future self. Never passwords or account details."
              />
              <Input
                aria-label={`Link for ${item.title}`}
                value={url}
                maxLength={500}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https:// link (optional)"
              />
              <Button
                size="sm"
                disabled={busyId !== null}
                onClick={() => update(item, item.status, true)}
              >
                Save note
              </Button>
            </div>
          ) : null}
          {item.evidenceNote && openId !== item.id ? (
            <p className="text-muted-foreground mt-2 text-xs">{item.evidenceNote}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
