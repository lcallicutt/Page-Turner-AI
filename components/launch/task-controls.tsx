"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  createLaunchTaskAction,
  deleteLaunchTaskAction,
  updateLaunchTaskAction,
} from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

type TaskStatus =
  "not_started" | "in_progress" | "completed" | "skipped" | "blocked" | "needs_recheck";

const STATUS_OPTIONS: [TaskStatus, string][] = [
  ["not_started", "Not started"],
  ["in_progress", "In progress"],
  ["completed", "Done"],
  ["skipped", "Skipped"],
  ["blocked", "Blocked"],
  ["needs_recheck", "Needs recheck"],
];

/**
 * Status select plus optional evidence for one checklist task. Every
 * change saves immediately with a visible saving state; evidence is
 * never required to complete anything.
 */
export function TaskStatusControl({
  taskId,
  status,
  evidenceUrl,
  evidenceNote,
  taskTitle,
}: {
  taskId: string;
  status: TaskStatus;
  evidenceUrl: string | null;
  evidenceNote: string | null;
  taskTitle: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [note, setNote] = React.useState(evidenceNote ?? "");
  const [url, setUrl] = React.useState(evidenceUrl ?? "");

  const save = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    const result = await updateLaunchTaskAction({ taskId, ...payload });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`Status for ${taskTitle}`}
          className={`${selectClass} w-auto`}
          value={status}
          disabled={busy}
          onChange={(e) => save({ status: e.target.value })}
        >
          {STATUS_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <span aria-live="polite" className="text-muted-foreground text-xs">
          {busy ? "Saving…" : ""}
        </span>
      </div>
      <details className="text-sm">
        <summary className="text-muted-foreground cursor-pointer text-xs">
          Evidence (optional)
        </summary>
        <div className="mt-2 space-y-2">
          <Input
            aria-label={`Evidence link for ${taskTitle}`}
            value={url}
            maxLength={500}
            placeholder="https:// link (optional)"
            onChange={(e) => setUrl(e.target.value)}
          />
          <Textarea
            aria-label={`Evidence note for ${taskTitle}`}
            rows={2}
            maxLength={600}
            value={note}
            placeholder="What you did, for your future self."
            onChange={(e) => setNote(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => save({ evidenceUrl: url || "", evidenceNote: note || null })}
          >
            Save evidence
          </Button>
        </div>
      </details>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Calendar date controls for one task: nudge a day earlier or later,
 * pick a date directly, or clear it — all keyboard-usable, no drag.
 */
export function TaskDateControls({
  taskId,
  dueDate,
  status,
  taskTitle,
}: {
  taskId: string;
  /** ISO date (yyyy-mm-dd) or null. */
  dueDate: string | null;
  status: TaskStatus;
  taskTitle: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const save = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    const result = await updateLaunchTaskAction({ taskId, ...payload });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  const shift = (days: number) => {
    const base = dueDate ? new Date(`${dueDate}T12:00:00Z`) : new Date();
    base.setUTCDate(base.getUTCDate() + days);
    void save({ dueDate: base.toISOString().slice(0, 10) });
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-label={`Move ${taskTitle} one day earlier`}
        onClick={() => shift(-1)}
      >
        Earlier
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-label={`Move ${taskTitle} one day later`}
        onClick={() => shift(1)}
      >
        Later
      </Button>
      <Input
        type="date"
        aria-label={`Due date for ${taskTitle}`}
        className="h-8 w-auto"
        value={dueDate ?? ""}
        disabled={busy}
        onChange={(e) => save({ dueDate: e.target.value || null })}
      />
      {dueDate ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          aria-label={`Clear due date for ${taskTitle}`}
          onClick={() => save({ dueDate: null })}
        >
          Clear
        </Button>
      ) : null}
      <select
        aria-label={`Status for ${taskTitle}`}
        className={`${selectClass} h-8 w-auto`}
        value={status}
        disabled={busy}
        onChange={(e) => save({ status: e.target.value })}
      >
        {STATUS_OPTIONS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
      {error ? (
        <p role="alert" className="text-destructive w-full text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const SECTION_OPTIONS: [string, string][] = [
  ["strategy", "Strategy"],
  ["book-listing", "Book and listing"],
  ["assets", "Launch assets"],
  ["email", "Email campaign"],
  ["social", "Social campaign"],
  ["outreach", "Launch team and outreach"],
  ["launch-day", "Launch day"],
  ["post-launch", "Post-launch"],
];

/** Add a custom task to the checklist. Custom tasks are never regenerated away. */
export function AddTaskForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [section, setSection] = React.useState("strategy");
  const [channel, setChannel] = React.useState("all");
  const [requiredLevel, setRequiredLevel] = React.useState("optional");
  const [dueDate, setDueDate] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    setError(null);
    const result = await createLaunchTaskAction({
      projectId,
      section,
      channel,
      title,
      description: description || null,
      requiredLevel,
      dueDate: dueDate || null,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTitle("");
    setDescription("");
    setDueDate("");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Task title">
          <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Section">
          <select
            className={selectClass}
            value={section}
            onChange={(e) => setSection(e.target.value)}
          >
            {SECTION_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Channel">
          <select
            className={selectClass}
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          >
            <option value="all">Every launch</option>
            <option value="email">Email</option>
            <option value="social">Social</option>
            <option value="outreach">Outreach</option>
            <option value="reviews">Reviews</option>
          </select>
        </Field>
        <Field label="Importance">
          <select
            className={selectClass}
            value={requiredLevel}
            onChange={(e) => setRequiredLevel(e.target.value)}
          >
            <option value="required">Required</option>
            <option value="recommended">Recommended</option>
            <option value="optional">Optional</option>
            <option value="conditional">Conditional</option>
          </select>
        </Field>
        <Field label="Due date (optional)">
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field label="Description (optional)">
          <Input
            value={description}
            maxLength={600}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>
      <Button size="sm" onClick={add} disabled={busy || title.trim() === ""}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Add task
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Delete one of the author's own custom tasks. Template tasks cannot be deleted. */
export function DeleteTaskButton({ taskId, taskTitle }: { taskId: string; taskTitle: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-label={`Delete custom task ${taskTitle}`}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await deleteLaunchTaskAction({ taskId });
          setBusy(false);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          router.refresh();
        }}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>
      {error ? (
        <span role="alert" className="text-destructive text-sm">
          {error}
        </span>
      ) : null}
    </span>
  );
}
