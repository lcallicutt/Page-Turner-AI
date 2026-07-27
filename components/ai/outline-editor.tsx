"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";

import { saveOutlineAction } from "@/lib/actions/ai";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SaveStatusIndicator } from "@/components/planning/save-status";
import { useAutosave } from "@/hooks/use-autosave";

export interface OutlineEditorChapter {
  title: string;
  summary: string;
  keyPointsText: string;
  readerOutcome: string;
  estimatedWordCount: string;
  /** Section breakdown, carried through saves untouched. */
  sections: { title: string; summary: string }[];
}

export interface OutlineEditorInitial {
  introductionSummary: string;
  introductionHook: string;
  conclusionSummary: string;
  conclusionCallToAction: string;
  chapters: OutlineEditorChapter[];
}

type EditorChapter = OutlineEditorChapter & { key: string };

type EditorValues = {
  introductionSummary: string;
  introductionHook: string;
  conclusionSummary: string;
  conclusionCallToAction: string;
  chapters: EditorChapter[];
};

let keyCounter = 0;
const nextKey = () => `chapter-${++keyCounter}`;

function toPayload(projectId: string, outlineId: string, values: EditorValues) {
  return {
    projectId,
    outlineId,
    introductionSummary: values.introductionSummary,
    introductionHook: values.introductionHook,
    conclusionSummary: values.conclusionSummary,
    conclusionCallToAction: values.conclusionCallToAction,
    chapters: values.chapters.map((chapter) => {
      const estimated = Number.parseInt(chapter.estimatedWordCount, 10);
      return {
        title: chapter.title,
        summary: chapter.summary,
        keyPoints: chapter.keyPointsText
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.length > 0),
        readerOutcome: chapter.readerOutcome,
        estimatedWordCount: Number.isFinite(estimated) && estimated >= 0 ? estimated : null,
        sections: chapter.sections.length > 0 ? chapter.sections : null,
      };
    }),
  };
}

/**
 * Outline editor with autosave. Edits collapse into a single "working copy"
 * version server-side; generated versions are never modified, so the
 * version history on the review page stays trustworthy.
 *
 * Sections within chapters are intentionally read-only in the editor —
 * chapter-level regeneration is the way to reshape them. They are carried
 * through every save untouched so a generated breakdown is never lost.
 */
export function OutlineEditor({
  projectId,
  outlineId,
  initial,
  canRegenerate,
}: {
  projectId: string;
  /** The outline version this editor was rendered from. */
  outlineId: string;
  initial: OutlineEditorInitial;
  canRegenerate: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = React.useState<EditorValues>(() => ({
    ...initial,
    chapters: initial.chapters.map((chapter) => ({ ...chapter, key: nextKey() })),
  }));
  const [regenIndex, setRegenIndex] = React.useState<number | null>(null);
  const [regenError, setRegenError] = React.useState<string | null>(null);
  const [instructions, setInstructions] = React.useState<Record<number, string>>({});

  const isValid =
    values.chapters.length > 0 &&
    values.chapters.every((chapter) => chapter.title.trim().length > 0);

  // Once the server reports this editor's version has been superseded,
  // autosaving stops: anything it sent would be older than what is stored.
  const [isStale, setIsStale] = React.useState(false);

  /**
   * The version this editor is currently writing to. It is not the prop
   * forever: the first edit to a generated or restored outline snapshots a
   * new working-copy version, and every later save has to address *that*
   * one. Tracking the server's answer is what keeps a normal editing
   * session from being rejected as stale after its first save.
   */
  const outlineIdRef = React.useRef(outlineId);

  const { status, saveNow } = useAutosave({
    values,
    enabled: isValid && !isStale,
    debounceMs: 2000,
    onSave: async (current) => {
      const result = await saveOutlineAction(
        toPayload(projectId, outlineIdRef.current, current),
      );
      if (!result.ok) return false;

      if (result.data.stale) {
        // The outline moved on for a reason other than our own saves, so
        // this content was *not* written. Reporting failure keeps the
        // autosave hook from marking it saved, and the reload below brings
        // in the authoritative version.
        setIsStale(true);
        router.refresh();
        return false;
      }

      outlineIdRef.current = result.data.outlineId;
      return true;
    },
  });

  function updateChapter(index: number, patch: Partial<OutlineEditorChapter>) {
    setValues((prev) => ({
      ...prev,
      chapters: prev.chapters.map((chapter, i) =>
        i === index ? { ...chapter, ...patch } : chapter,
      ),
    }));
  }

  function moveChapter(index: number, direction: -1 | 1) {
    setValues((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.chapters.length) return prev;
      const chapters = [...prev.chapters];
      [chapters[index], chapters[target]] = [chapters[target], chapters[index]];
      return { ...prev, chapters };
    });
  }

  function removeChapter(index: number) {
    setValues((prev) => {
      if (prev.chapters.length <= 1) return prev;
      return { ...prev, chapters: prev.chapters.filter((_, i) => i !== index) };
    });
  }

  function addChapter() {
    setValues((prev) => ({
      ...prev,
      chapters: [
        ...prev.chapters,
        {
          key: nextKey(),
          title: "",
          summary: "",
          keyPointsText: "",
          readerOutcome: "",
          estimatedWordCount: "",
          sections: [],
        },
      ],
    }));
  }

  async function regenerateChapter(index: number) {
    setRegenError(null);
    // Persist any pending edits first so the regeneration builds on what
    // the author currently sees.
    const saved = await saveNow();
    if (!saved) {
      setRegenError("Save your changes before regenerating this chapter.");
      return;
    }
    setRegenIndex(index);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/outline/chapter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterIndex: index,
          instructions: instructions[index]?.trim() || undefined,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !payload?.ok) {
        setRegenError(payload?.error ?? "AI generation failed. Please try again.");
        return;
      }
      router.refresh();
    } catch {
      setRegenError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setRegenIndex(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <SaveStatusIndicator status={status} />
        {!isValid && (
          <p className="text-destructive text-sm">
            Every chapter needs a title before changes can be saved.
          </p>
        )}
      </div>
      {isStale && (
        <p role="status" className="text-muted-foreground text-sm">
          This outline was updated elsewhere, so your unsaved edits here were not applied.
          Reloading the current version…
        </p>
      )}
      {regenError && (
        <p role="alert" className="text-destructive text-sm">
          {regenError}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Introduction</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="intro-summary">What the introduction establishes</Label>
            <Textarea
              id="intro-summary"
              value={values.introductionSummary}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, introductionSummary: e.target.value }))
              }
              rows={3}
              maxLength={3000}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="intro-hook">Opening hook</Label>
            <Textarea
              id="intro-hook"
              value={values.introductionHook}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, introductionHook: e.target.value }))
              }
              rows={2}
              maxLength={3000}
            />
          </div>
        </CardContent>
      </Card>

      <ol className="flex flex-col gap-4">
        {values.chapters.map((chapter, index) => (
          <li key={chapter.key}>
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle asChild>
                    <h2 className="text-lg">Chapter {index + 1}</h2>
                  </CardTitle>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => moveChapter(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move chapter ${index + 1} up`}
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => moveChapter(index, 1)}
                      disabled={index === values.chapters.length - 1}
                      aria-label={`Move chapter ${index + 1} down`}
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeChapter(index)}
                      disabled={values.chapters.length <= 1}
                      aria-label={`Remove chapter ${index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`chapter-${index}-title`}>Chapter title</Label>
                  <Input
                    id={`chapter-${index}-title`}
                    value={chapter.title}
                    onChange={(e) => updateChapter(index, { title: e.target.value })}
                    maxLength={200}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`chapter-${index}-summary`}>Summary</Label>
                  <Textarea
                    id={`chapter-${index}-summary`}
                    value={chapter.summary}
                    onChange={(e) => updateChapter(index, { summary: e.target.value })}
                    rows={3}
                    maxLength={2000}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`chapter-${index}-keypoints`}>
                    Key points (one per line)
                  </Label>
                  <Textarea
                    id={`chapter-${index}-keypoints`}
                    value={chapter.keyPointsText}
                    onChange={(e) => updateChapter(index, { keyPointsText: e.target.value })}
                    rows={4}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={`chapter-${index}-outcome`}>Reader outcome</Label>
                    <Input
                      id={`chapter-${index}-outcome`}
                      value={chapter.readerOutcome}
                      onChange={(e) => updateChapter(index, { readerOutcome: e.target.value })}
                      maxLength={1000}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={`chapter-${index}-words`}>Estimated words</Label>
                    <Input
                      id={`chapter-${index}-words`}
                      inputMode="numeric"
                      value={chapter.estimatedWordCount}
                      onChange={(e) =>
                        updateChapter(index, { estimatedWordCount: e.target.value })
                      }
                    />
                  </div>
                </div>

                {chapter.sections.length > 0 && (
                  <div className="rounded-md border px-3 py-2">
                    <h3 className="text-sm font-medium">Sections</h3>
                    <ul className="text-muted-foreground mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
                      {chapter.sections.map((section) => (
                        <li key={section.title}>
                          <span className="text-foreground">{section.title}</span>
                          {section.summary && <> — {section.summary}</>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {canRegenerate && (
                  <details className="rounded-md border px-3 py-2">
                    <summary className="cursor-pointer text-sm font-medium">
                      Regenerate this chapter with AI
                    </summary>
                    <div className="mt-3 flex flex-col gap-3">
                      <p className="text-muted-foreground text-sm">
                        Replaces only this chapter. Your other chapters stay exactly as they
                        are, and the previous outline remains in version history.
                      </p>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor={`chapter-${index}-instructions`}>
                          Guidance for the AI (optional)
                        </Label>
                        <Textarea
                          id={`chapter-${index}-instructions`}
                          value={instructions[index] ?? ""}
                          onChange={(e) =>
                            setInstructions((prev) => ({
                              ...prev,
                              [index]: e.target.value,
                            }))
                          }
                          rows={2}
                          maxLength={1000}
                        />
                      </div>
                      <div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => regenerateChapter(index)}
                          disabled={regenIndex !== null}
                        >
                          {regenIndex === index ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Sparkles className="size-4" aria-hidden="true" />
                          )}
                          Regenerate chapter
                        </Button>
                      </div>
                    </div>
                  </details>
                )}
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>

      <div>
        <Button type="button" variant="outline" onClick={addChapter}>
          <Plus className="size-4" aria-hidden="true" />
          Add chapter
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Conclusion</h2>
          </CardTitle>
          <CardDescription>
            Wrap up the journey and point the reader to their next step.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="conclusion-summary">What the conclusion ties together</Label>
            <Textarea
              id="conclusion-summary"
              value={values.conclusionSummary}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, conclusionSummary: e.target.value }))
              }
              rows={3}
              maxLength={3000}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="conclusion-cta">Call to action</Label>
            <Textarea
              id="conclusion-cta"
              value={values.conclusionCallToAction}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, conclusionCallToAction: e.target.value }))
              }
              rows={2}
              maxLength={3000}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
