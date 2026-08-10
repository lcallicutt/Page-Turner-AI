"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveReviewWorkflowAction } from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

export interface ReviewWorkflowView {
  workflowId: string | null;
  workflowName: string;
  audience: string | null;
  timing: string | null;
  requestText: string;
  followUpText: string | null;
  thankYouText: string | null;
  destinationUrl: string | null;
  status: string;
  honestyAcknowledged: boolean;
}

interface ReviewDraft {
  request_text: string;
  follow_up_text: string;
  thank_you_text: string;
  risk_flags: string[];
  honesty_confirmation: string;
}

/**
 * The honest review workflow. Risky wording is flagged, never silently
 * rewritten and never a blocker — the author keeps editorial control
 * with the warning visible. Marking the workflow ready requires the
 * honesty acknowledgment (enforced server-side too).
 */
export function ReviewWorkflowForm({
  projectId,
  initial,
}: {
  projectId: string;
  initial: ReviewWorkflowView;
}) {
  const router = useRouter();
  const [state, setState] = React.useState(initial);
  const [flags, setFlags] = React.useState<{ code: string; message: string }[]>([]);
  const [draft, setDraft] = React.useState<ReviewDraft | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const patch = <K extends keyof ReviewWorkflowView>(key: K, value: ReviewWorkflowView[K]) =>
    setState((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setBusy("save");
    setError(null);
    setNotice(null);
    const result = await saveReviewWorkflowAction({
      projectId,
      ...(state.workflowId ? { workflowId: state.workflowId } : {}),
      workflowName: state.workflowName,
      audience: state.audience,
      timing: state.timing,
      requestText: state.requestText,
      followUpText: state.followUpText,
      thankYouText: state.thankYouText,
      destinationUrl: state.destinationUrl ?? "",
      status: state.status,
      honestyAcknowledged: state.honestyAcknowledged,
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setState((current) => ({ ...current, workflowId: result.data.workflowId }));
    setFlags(result.data.flags);
    setNotice("Saved.");
    router.refresh();
  };

  const generate = async () => {
    setBusy("ai");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "review-request",
          ...(state.audience ? { audience: state.audience } : {}),
          ...(state.timing ? { timing: state.timing } : {}),
        }),
      });
      const result = await response.json();
      if (!result.ok) {
        setError(result.error ?? "That did not work.");
        return;
      }
      setDraft(result.data?.output ?? null);
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Workflow name">
          <Input
            value={state.workflowName}
            maxLength={200}
            onChange={(e) => patch("workflowName", e.target.value)}
          />
        </Field>
        <Field label="Who you will ask">
          <Input
            value={state.audience ?? ""}
            maxLength={600}
            placeholder="e.g. every reader who finished it"
            onChange={(e) => patch("audience", e.target.value || null)}
          />
        </Field>
        <Field label="When you will ask">
          <Input
            value={state.timing ?? ""}
            maxLength={600}
            placeholder="e.g. one week after launch"
            onChange={(e) => patch("timing", e.target.value || null)}
          />
        </Field>
        <Field label="Where the review is left (URL)">
          <Input
            type="url"
            value={state.destinationUrl ?? ""}
            maxLength={500}
            placeholder="https://…"
            onChange={(e) => patch("destinationUrl", e.target.value || null)}
          />
        </Field>
      </div>

      <Field label="Review request">
        <Textarea
          rows={5}
          maxLength={20000}
          value={state.requestText}
          onChange={(e) => patch("requestText", e.target.value)}
        />
      </Field>
      <Field label="Follow-up (optional)">
        <Textarea
          rows={4}
          maxLength={20000}
          value={state.followUpText ?? ""}
          onChange={(e) => patch("followUpText", e.target.value || null)}
        />
      </Field>
      <Field label="Thank-you (optional)">
        <Textarea
          rows={3}
          maxLength={2000}
          value={state.thankYouText ?? ""}
          onChange={(e) => patch("thankYouText", e.target.value || null)}
        />
      </Field>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={state.honestyAcknowledged}
          onChange={(e) => patch("honestyAcknowledged", e.target.checked)}
        />
        I will ask every reader for an honest review, unconditionally, with nothing offered in
        return.
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <Field label="Status">
          <select
            className={selectClass}
            value={state.status}
            onChange={(e) => patch("status", e.target.value)}
          >
            <option value="draft">Draft</option>
            <option value="ready">Ready</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </select>
        </Field>
      </div>
      <p className="text-muted-foreground text-xs">
        Marking the workflow ready requires the honesty acknowledgment above.
      </p>

      <Button onClick={save} disabled={busy !== null || state.workflowName.trim() === ""}>
        {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Save workflow
      </Button>

      {flags.length > 0 ? (
        <div
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40"
        >
          <p className="font-medium">Wording worth reviewing (saved anyway — your call)</p>
          <ul className="mt-1 list-disc pl-5">
            {flags.map((flag) => (
              <li key={flag.code}>{flag.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-2 rounded-lg border p-3">
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={generate}>
          {busy === "ai" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          Draft honest request
        </Button>
        <p className="text-muted-foreground text-xs">
          The AI drafts a neutral, unconditional request. Nothing is saved until you paste it
          into the fields above yourself.
        </p>
        {draft ? (
          <div className="space-y-2 text-sm">
            {[
              ["Request", draft.request_text],
              ["Follow-up", draft.follow_up_text],
              ["Thank-you", draft.thank_you_text],
            ].map(([label, value]) => (
              <div key={label} className="rounded-md border p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{label}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (label === "Request") patch("requestText", value);
                      if (label === "Follow-up") patch("followUpText", value);
                      if (label === "Thank-you") patch("thankYouText", value);
                      setNotice(`${label} loaded into the form — review and save.`);
                    }}
                  >
                    Load into form
                  </Button>
                </div>
                <p className="text-muted-foreground whitespace-pre-wrap">{value}</p>
              </div>
            ))}
            {draft.risk_flags.length > 0 ? (
              <div role="alert" className="text-sm">
                <p className="font-medium">Risk notes on this draft</p>
                <ul className="list-disc pl-5">
                  {draft.risk_flags.map((flag, index) => (
                    <li key={index}>{flag}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="text-muted-foreground text-xs">{draft.honesty_confirmation}</p>
          </div>
        ) : null}
      </div>

      {notice ? (
        <p aria-live="polite" className="text-sm font-medium">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
