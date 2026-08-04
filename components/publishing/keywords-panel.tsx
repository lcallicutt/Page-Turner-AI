"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Sparkles, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addKeywordAction,
  createKeywordSetAction,
  setKeywordSetStatusAction,
  updateKeywordAction,
} from "@/lib/actions/publishing";

export interface KeywordSetView {
  id: string;
  setName: string;
  format: string;
  status: string;
  candidates: {
    id: string;
    phrase: string;
    intent: string | null;
    source: string;
    rationale: string | null;
    relevanceScore: number | null;
    specificityScore: number | null;
    prohibitedRisk: string | null;
    selected: boolean;
  }[];
}

/**
 * Keyword planning. Scores are labelled guidance — the product has no
 * marketplace data and shows none. Risk flags are shown prominently but
 * decide nothing; the author selects.
 */
export function KeywordsPanel({
  projectId,
  sets,
}: {
  projectId: string;
  sets: KeywordSetView[];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [newSetName, setNewSetName] = React.useState("");
  const [phrase, setPhrase] = React.useState("");

  const act = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setError(null);
    const result = await fn();
    setBusy(null);
    if (!result.ok) setError(result.error ?? "That did not work.");
    else router.refresh();
  };

  const generate = async (setId: string) => {
    setBusy(`gen-${setId}`);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/publishing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "keywords", keywordSetId: setId }),
      });
      const payload = await response.json();
      if (!payload.ok) setError(payload.error ?? "That did not work.");
      else router.refresh();
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-52 flex-1 space-y-1">
          <label htmlFor="new-set" className="text-sm font-medium">
            New keyword set
          </label>
          <Input
            id="new-set"
            value={newSetName}
            maxLength={100}
            placeholder="e.g. Ebook launch set"
            onChange={(event) => setNewSetName(event.target.value)}
          />
        </div>
        <Button
          size="sm"
          disabled={busy !== null || newSetName.trim().length === 0}
          onClick={() =>
            act("create", () =>
              createKeywordSetAction({
                projectId,
                setName: newSetName.trim(),
                format: "ebook",
                marketplace: "amazon.com",
              }),
            ).then(() => setNewSetName(""))
          }
        >
          <Plus className="mr-2 h-4 w-4" />
          Create set
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      {sets.map((set) => (
        <div key={set.id} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{set.setName}</h3>
            <Badge variant="outline">{set.format}</Badge>
            <Badge variant={set.status === "selected" ? "default" : "secondary"}>
              {set.status}
            </Badge>
            <span className="ml-auto flex flex-wrap gap-1">
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => generate(set.id)}
              >
                {busy === `gen-${set.id}` ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="mr-2 h-4 w-4" />
                )}
                Generate ideas
              </Button>
              {set.status !== "selected" ? (
                <Button
                  size="sm"
                  disabled={busy !== null || !set.candidates.some((c) => c.selected)}
                  onClick={() =>
                    act(`sel-${set.id}`, () =>
                      setKeywordSetStatusAction({ keywordSetId: set.id, status: "selected" }),
                    )
                  }
                >
                  Mark set selected
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() =>
                    act(`arch-${set.id}`, () =>
                      setKeywordSetStatusAction({ keywordSetId: set.id, status: "archived" }),
                    )
                  }
                >
                  Archive
                </Button>
              )}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <Input
              aria-label={`Add a phrase to ${set.setName}`}
              className="min-w-52 flex-1"
              value={phrase}
              maxLength={120}
              placeholder="Add your own phrase"
              onChange={(event) => setPhrase(event.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null || phrase.trim().length < 2}
              onClick={() =>
                act(`add-${set.id}`, () =>
                  addKeywordAction({ keywordSetId: set.id, phrase: phrase.trim() }),
                ).then(() => setPhrase(""))
              }
            >
              Add
            </Button>
          </div>

          <ul className="space-y-2">
            {set.candidates.map((candidate) => (
              <li key={candidate.id} className="rounded-md border p-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-pressed={candidate.selected}
                    aria-label={`${candidate.selected ? "Deselect" : "Select"} ${candidate.phrase}`}
                    disabled={busy !== null}
                    onClick={() =>
                      act(`star-${candidate.id}`, () =>
                        updateKeywordAction({
                          candidateId: candidate.id,
                          selected: !candidate.selected,
                        }),
                      )
                    }
                  >
                    <Star
                      className={`h-4 w-4 ${candidate.selected ? "fill-amber-400 text-amber-500" : ""}`}
                      aria-hidden
                    />
                  </Button>
                  <span className="font-medium">{candidate.phrase}</span>
                  {candidate.intent ? (
                    <Badge variant="outline">{candidate.intent}</Badge>
                  ) : null}
                  <Badge variant="secondary">
                    {candidate.source === "ai" ? "AI idea" : "yours"}
                  </Badge>
                  {candidate.relevanceScore !== null ? (
                    <span className="text-muted-foreground text-xs">
                      relevance {candidate.relevanceScore} · specificity{" "}
                      {candidate.specificityScore} (guidance, not market data)
                    </span>
                  ) : null}
                </div>
                {candidate.rationale ? (
                  <p className="text-muted-foreground mt-1 text-xs">{candidate.rationale}</p>
                ) : null}
                {candidate.prohibitedRisk ? (
                  <p className="mt-1 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    {candidate.prohibitedRisk} — your call, not a legal ruling.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
