"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateMilestoneAction } from "@/lib/actions/launch";
import { Field } from "./field";

/** Set, complete, or skip the cover-reveal milestone. */
export function CoverRevealMilestoneForm({
  milestoneId,
  targetDate,
  status,
}: {
  milestoneId: string;
  targetDate: string | null;
  status: string;
}) {
  const router = useRouter();
  const [date, setDate] = React.useState(targetDate ?? "");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const save = async (key: string, payload: Record<string, unknown>) => {
    setBusy(key);
    setError(null);
    const result = await updateMilestoneAction({ milestoneId, ...payload });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Reveal date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Button
          size="sm"
          disabled={busy !== null}
          onClick={() => save("date", { targetDate: date || null, status: "pending" })}
        >
          {busy === "date" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save reveal date
        </Button>
        {status !== "completed" ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() =>
              save("done", {
                status: "completed",
                actualDate: new Date().toISOString().slice(0, 10),
              })
            }
          >
            {busy === "done" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Mark revealed
          </Button>
        ) : null}
        {status !== "skipped" ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => save("skip", { status: "skipped" })}
          >
            {busy === "skip" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Mark not applicable
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => save("unskip", { status: "pending" })}
          >
            Reinstate
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        Skipping a cover reveal is a valid decision — it never blocks your launch.
      </p>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface CoverRevealOutput {
  reveal_headline: string;
  reveal_caption: string;
  email_subject: string;
  email_body: string;
  platform_variants: { platform: string; caption: string }[];
  call_to_action: string;
  assumptions?: string[];
}

/** Draft cover-reveal copy with AI. Nothing is saved — the author copies what they keep. */
export function CoverRevealDraftButton({ projectId }: { projectId: string }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [output, setOutput] = React.useState<CoverRevealOutput | null>(null);

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(`Copied ${label}.`);
    } catch {
      setError("Your browser would not let us copy. Select the text manually.");
    }
  };

  return (
    <div className="space-y-3">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          setNotice(null);
          try {
            const response = await fetch(`/api/projects/${projectId}/ai/launch`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tool: "cover-reveal" }),
            });
            const result = await response.json();
            if (!result.ok) {
              setError(result.error ?? "That did not work.");
              return;
            }
            setOutput(result.data?.output ?? null);
          } catch {
            setError("That did not work. Check your connection and try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" />
        )}
        Draft cover-reveal copy
      </Button>

      {output ? (
        <div className="space-y-3">
          <p className="text-muted-foreground text-xs">
            Drafts for you to review and save — nothing below is stored until you paste it into
            a post, email, or asset yourself.
          </p>
          {[
            ["Headline", output.reveal_headline],
            ["Caption", output.reveal_caption],
            ["Email subject", output.email_subject],
            ["Email body", output.email_body],
            ["Call to action", output.call_to_action],
            ...output.platform_variants.map(
              (variant) => [`${variant.platform} caption`, variant.caption] as [string, string],
            ),
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{label}</span>
                <Button size="sm" variant="ghost" onClick={() => copy(label, value)}>
                  <Copy className="mr-2 h-4 w-4" />
                  Copy
                </Button>
              </div>
              <p className="text-muted-foreground mt-1 whitespace-pre-wrap">{value}</p>
            </div>
          ))}
        </div>
      ) : null}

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
