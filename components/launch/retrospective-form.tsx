"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveRetrospectiveAction } from "@/lib/actions/launch";
import { Field } from "./field";

export interface RetrospectiveView {
  goalSummary: string | null;
  wins: string | null;
  challenges: string | null;
  lessons: string | null;
  bestChannel: string | null;
  bestContent: string | null;
  audienceFeedback: string | null;
  whatToRepeat: string | null;
  whatToChange: string | null;
  next30Days: string | null;
  next90Days: string | null;
  completed: boolean;
}

interface RetroSummary {
  summary: string;
  wins: string[];
  challenges: string[];
  lessons: string[];
  repeat: string[];
  change: string[];
  next_30_days: string;
  next_90_days: string;
  missing_information: string[];
}

const AREAS: [keyof RetrospectiveView, string][] = [
  ["goalSummary", "What you set out to do"],
  ["wins", "Wins"],
  ["challenges", "Challenges"],
  ["lessons", "Lessons"],
  ["audienceFeedback", "Audience feedback"],
  ["whatToRepeat", "What to repeat next time"],
  ["whatToChange", "What to change next time"],
  ["next30Days", "Next 30 days"],
  ["next90Days", "Next 90 days"],
];

/** The author's own launch review. AI summarizes only what was recorded. */
export function RetrospectiveForm({
  projectId,
  initial,
}: {
  projectId: string;
  initial: RetrospectiveView;
}) {
  const router = useRouter();
  const [state, setState] = React.useState(initial);
  const [summary, setSummary] = React.useState<RetroSummary | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const patch = (key: keyof RetrospectiveView, value: string) =>
    setState((current) => ({ ...current, [key]: value || null }));

  const save = async (markComplete: boolean) => {
    setBusy(markComplete ? "complete" : "save");
    setError(null);
    setNotice(null);
    const result = await saveRetrospectiveAction({
      projectId,
      goalSummary: state.goalSummary,
      wins: state.wins,
      challenges: state.challenges,
      lessons: state.lessons,
      bestChannel: state.bestChannel,
      bestContent: state.bestContent,
      audienceFeedback: state.audienceFeedback,
      whatToRepeat: state.whatToRepeat,
      whatToChange: state.whatToChange,
      next30Days: state.next30Days,
      next90Days: state.next90Days,
      markComplete,
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNotice(markComplete ? "Saved and marked complete." : "Saved.");
    if (markComplete) setState((current) => ({ ...current, completed: true }));
    router.refresh();
  };

  const summarize = async () => {
    setBusy("ai");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "retrospective" }),
      });
      const result = await response.json();
      if (!result.ok) {
        setError(result.error ?? "That did not work.");
        return;
      }
      setSummary(result.data?.output ?? null);
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {AREAS.map(([key, label]) => (
        <Field key={key} label={label}>
          <Textarea
            rows={3}
            maxLength={2000}
            value={(state[key] as string | null) ?? ""}
            onChange={(e) => patch(key, e.target.value)}
          />
        </Field>
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Best channel (in your judgment)">
          <Input
            value={state.bestChannel ?? ""}
            maxLength={200}
            onChange={(e) => patch("bestChannel", e.target.value)}
          />
        </Field>
        <Field label="Best content (in your judgment)">
          <Input
            value={state.bestContent ?? ""}
            maxLength={600}
            onChange={(e) => patch("bestContent", e.target.value)}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy !== null} onClick={() => save(false)}>
          {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save
        </Button>
        <Button variant="outline" disabled={busy !== null} onClick={() => save(true)}>
          {busy === "complete" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save and mark complete
        </Button>
        {state.completed ? (
          <span className="text-muted-foreground text-sm">Marked complete.</span>
        ) : null}
      </div>

      <div className="space-y-2 rounded-lg border p-3">
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={summarize}>
          {busy === "ai" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          Summarize my notes
        </Button>
        <p className="text-muted-foreground text-xs">
          AI summarizes only what you recorded — it never invents results.
        </p>
        {summary ? (
          <div className="space-y-2 text-sm">
            {summary.missing_information.length > 0 ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-2 dark:border-amber-900 dark:bg-amber-950/40">
                <p className="font-medium">Not recorded (so not summarized)</p>
                <ul className="list-disc pl-5">
                  {summary.missing_information.map((entry, index) => (
                    <li key={index}>{entry}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="whitespace-pre-wrap">{summary.summary}</p>
            {(
              [
                ["Wins", summary.wins],
                ["Challenges", summary.challenges],
                ["Lessons", summary.lessons],
                ["Repeat", summary.repeat],
                ["Change", summary.change],
              ] as [string, string[]][]
            )
              .filter(([, entries]) => entries.length > 0)
              .map(([label, entries]) => (
                <div key={label}>
                  <p className="font-medium">{label}</p>
                  <ul className="text-muted-foreground list-disc pl-5">
                    {entries.map((entry, index) => (
                      <li key={index}>{entry}</li>
                    ))}
                  </ul>
                </div>
              ))}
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
