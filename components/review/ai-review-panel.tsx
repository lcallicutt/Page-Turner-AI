"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ReviewResult {
  runId: string;
  status: "completed" | "partial";
  findingCount: number;
  dropped: number;
  batchCount: number;
  chaptersCovered: number;
  totalChapters: number;
  summary: string;
}

const LENSES: { key: string; name: string; blurb: string }[] = [
  {
    key: "developmental",
    name: "Structure and substance",
    blurb: "Does each chapter earn its place and deliver what the book promised?",
  },
  {
    key: "consistency",
    name: "Consistency across chapters",
    blurb: "Terms, facts, and definitions that disagree with each other.",
  },
  {
    key: "repetition",
    name: "Repeated ideas",
    blurb: "Ideas covered twice — and whether the repetition looks deliberate.",
  },
  {
    key: "tone",
    name: "Tone",
    blurb: "Passages that drift out of the voice you chose.",
  },
  {
    key: "point-of-view",
    name: "Point of view",
    blurb: "Switching between you, we, and I in ways that jar.",
  },
  {
    key: "reading-level",
    name: "Reading level",
    blurb: "Whether it is pitched at the reader you described.",
  },
  { key: "clarity", name: "Clarity", blurb: "Sentences that need re-reading." },
  { key: "flow", name: "Flow", blurb: "Abrupt jumps and chapters that stall." },
  {
    key: "copyedit",
    name: "Copyedit",
    blurb: "Grammar, punctuation, and usage. Not a professional copyedit.",
  },
  {
    key: "custom",
    name: "Ask your own question",
    blurb: "Anything specific you want a reader's eye on.",
  },
];

/**
 * Run an AI review over the manuscript.
 *
 * The result deliberately reports coverage, not just a count. A batched
 * review that read 8 of 12 chapters says so, because an author who
 * believes their whole book was reviewed will stop looking at the four
 * chapters nobody read.
 *
 * The request goes to a route handler rather than a server action so it
 * shares the usage accounting and duplicate-request lock with every other
 * AI feature in the product.
 */
export function AiReviewPanel({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [lens, setLens] = React.useState<string | null>(null);
  const [instructions, setInstructions] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ReviewResult | null>(null);

  const run = async () => {
    if (!lens) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewType: lens,
          instructions: instructions.trim() || undefined,
        }),
      });
      const payload = await response.json();
      if (!payload.ok) {
        setError(payload.error ?? "That did not work. Please try again.");
        return;
      }
      setResult(payload.data as ReviewResult);
      router.refresh();
    } catch {
      setError("That did not work. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Ask for an AI read</CardTitle>
        <CardDescription>
          One lens at a time. Each run produces notes for you to consider — nothing is
          changed in your chapters.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {LENSES.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={lens === option.key}
              onClick={() => setLens(option.key)}
              className={`rounded-lg border p-3 text-left transition-colors ${
                lens === option.key ? "border-primary bg-primary/5" : "hover:bg-muted/50"
              }`}
            >
              <span className="block text-sm font-medium">{option.name}</span>
              <span className="text-muted-foreground mt-0.5 block text-xs">
                {option.blurb}
              </span>
            </button>
          ))}
        </div>

        {lens === "custom" ? (
          <div className="space-y-2">
            <Label htmlFor="review-instructions">What would you like looked at?</Label>
            <Textarea
              id="review-instructions"
              rows={3}
              maxLength={1000}
              value={instructions}
              placeholder="Does chapter 4 assume too much? Is the promise in the introduction actually kept?"
              onChange={(event) => setInstructions(event.target.value)}
            />
          </div>
        ) : null}

        <Button onClick={run} disabled={busy || !lens}>
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          {busy ? "Reading your manuscript…" : "Run this review"}
        </Button>

        {busy ? (
          <p aria-live="polite" className="text-muted-foreground text-sm">
            A long book is read in several passes, so this can take a minute.
          </p>
        ) : null}

        {result ? (
          <div aria-live="polite" className="space-y-2 rounded-lg border p-3 text-sm">
            <p className="font-medium">
              {result.findingCount === 0
                ? "Nothing flagged."
                : `${result.findingCount} note${result.findingCount === 1 ? "" : "s"} to consider.`}
            </p>
            {/* Coverage stated plainly, always — this is the number that
                stops a partial review being mistaken for a complete one. */}
            <p className="text-muted-foreground">
              Read {result.chaptersCovered} of {result.totalChapters} chapters
              {result.batchCount > 1 ? ` in ${result.batchCount} passes` : ""}
              {result.status === "partial"
                ? ". Part of this run did not finish, so some chapters were not read."
                : "."}
            </p>
            {result.dropped > 0 ? (
              <p className="text-muted-foreground">
                {result.dropped} suggestion{result.dropped === 1 ? " was" : "s were"} discarded
                because {result.dropped === 1 ? "it quoted" : "they quoted"} text that is not
                in your manuscript.
              </p>
            ) : null}
            {result.summary ? <p>{result.summary}</p> : null}
            <p className="text-muted-foreground text-xs">
              This is a careful reader&apos;s opinion, not professional editorial review,
              and it cannot verify facts. Anything about your own experience or claims is
              yours to judge.
            </p>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
