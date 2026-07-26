"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2 } from "lucide-react";

import { DynamicListField } from "@/components/planning/dynamic-list-field";
import { Field } from "@/components/planning/field";
import { SaveStatusIndicator } from "@/components/planning/save-status";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAutosave } from "@/hooks/use-autosave";
import { saveChapterPlanAction } from "@/lib/actions/planning";
import { MAX_CHAPTERS, MIN_CHAPTERS } from "@/lib/planning/progress";
import { compareChapterWordsToTarget } from "@/lib/planning/writing-plan";

export type ChapterDraft = {
  workingTitle: string;
  mainTopic: string;
  keyPoints: string[];
  readerOutcome: string;
  estimatedWordCount: number | null;
};

export const EMPTY_CHAPTER: ChapterDraft = {
  workingTitle: "",
  mainTopic: "",
  keyPoints: [],
  readerOutcome: "",
  estimatedWordCount: null,
};

function toNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ChapterPlanner({
  projectId,
  initialChapters,
  targetWordCount,
}: {
  projectId: string;
  initialChapters: ChapterDraft[];
  targetWordCount: number | null;
}) {
  const router = useRouter();
  const [chapters, setChapters] = React.useState<ChapterDraft[]>(
    // A blank plan starts with five rows so the shape of the task is obvious.
    initialChapters.length > 0
      ? initialChapters
      : Array.from({ length: 5 }, () => ({ ...EMPTY_CHAPTER })),
  );
  const [error, setError] = React.useState<string | null>(null);
  const [isNavigating, setIsNavigating] = React.useState(false);
  const announcementRef = React.useRef<HTMLParagraphElement>(null);
  const [announcement, setAnnouncement] = React.useState("");

  const save = React.useCallback(
    async (next: ChapterDraft[]) => {
      const result = await saveChapterPlanAction({
        projectId,
        chapters: next.map((chapter) => ({
          workingTitle: chapter.workingTitle || null,
          mainTopic: chapter.mainTopic || null,
          keyPoints: chapter.keyPoints.filter((point) => point.trim().length > 0),
          readerOutcome: chapter.readerOutcome || null,
          estimatedWordCount: chapter.estimatedWordCount,
        })),
      });
      return result.ok;
    },
    [projectId],
  );

  const { status, saveNow } = useAutosave({ values: chapters, onSave: save });

  const update = (index: number, patch: Partial<ChapterDraft>) => {
    setChapters((current) =>
      current.map((chapter, i) => (i === index ? { ...chapter, ...patch } : chapter)),
    );
  };

  const addChapter = () => {
    if (chapters.length >= MAX_CHAPTERS) return;
    setChapters((current) => [...current, { ...EMPTY_CHAPTER }]);
    setAnnouncement(`Chapter ${chapters.length + 1} added.`);
  };

  const removeChapter = (index: number) => {
    setChapters((current) => {
      const next = current.filter((_, i) => i !== index);
      // Never autosave an empty list: chapter saves replace the whole plan, so
      // an empty payload would delete every stored chapter. Keeping one blank
      // card also gives the user somewhere to type next.
      return next.length > 0 ? next : [{ ...EMPTY_CHAPTER }];
    });
    setAnnouncement(`Chapter ${index + 1} removed.`);
  };

  /**
   * Keyboard-accessible reordering. Move up/down buttons are the primary
   * mechanism — no pointer-only drag interaction is required to reorder.
   */
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= chapters.length) return;
    setChapters((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setAnnouncement(`Chapter moved to position ${target + 1}.`);
    // Keep focus on the button the user pressed, now in its new row.
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(
          `[data-chapter-index="${target}"][data-direction="${direction}"]`,
        )
        ?.focus();
    });
  };

  const meaningfulCount = chapters.filter(
    (chapter) => chapter.workingTitle.trim() || chapter.mainTopic.trim(),
  ).length;

  const wordComparison = compareChapterWordsToTarget(targetWordCount, chapters);

  const handleContinue = async () => {
    if (meaningfulCount < MIN_CHAPTERS) {
      setError(
        `Add at least ${MIN_CHAPTERS} chapters with a title or main topic before continuing. You have ${meaningfulCount}.`,
      );
      announcementRef.current?.focus();
      return;
    }
    setError(null);
    setIsNavigating(true);
    const saved = await saveNow();
    if (!saved) {
      setIsNavigating(false);
      return;
    }
    router.push(`/dashboard/projects/${projectId}/summary`);
  };

  const handleSaveAndExit = async () => {
    setIsNavigating(true);
    const saved = await saveNow();
    if (!saved) {
      setIsNavigating(false);
      return;
    }
    router.push("/dashboard/projects");
  };

  const handleBack = async () => {
    setIsNavigating(true);
    await saveNow();
    router.push(`/dashboard/projects/${projectId}/plan?step=writing-plan`);
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h1 className="text-xl font-semibold">Chapter Planner</h1>
          </CardTitle>
          <CardDescription>
            Sketch the chapters that carry your reader from their challenge to their outcome.
            You need at least {MIN_CHAPTERS}; you can plan up to {MAX_CHAPTERS}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p
            ref={announcementRef}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            className="sr-only"
          >
            {announcement}
          </p>

          {error && (
            <div
              role="alert"
              className="border-destructive/50 bg-destructive/5 rounded-md border p-4"
            >
              <p className="text-destructive text-sm font-medium">{error}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>
              <span className="font-medium">{meaningfulCount}</span> chapter
              {meaningfulCount === 1 ? "" : "s"} planned
            </p>
            <p className="text-muted-foreground">
              Estimated total: {wordComparison.total.toLocaleString()} words
              {targetWordCount ? ` of ${targetWordCount.toLocaleString()} target` : ""}
            </p>
          </div>

          {wordComparison.isSignificant && wordComparison.difference !== null && (
            <div className="bg-muted/50 rounded-md border p-3 text-sm" aria-live="polite">
              Your chapter estimates are {Math.abs(wordComparison.difference).toLocaleString()}{" "}
              words {wordComparison.difference > 0 ? "above" : "below"} your book target. That
              is fine if it is deliberate — you can continue either way.
            </div>
          )}
        </CardContent>
      </Card>

      <ol className="flex flex-col gap-4">
        {chapters.map((chapter, index) => (
          <li key={index}>
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle asChild>
                    <h2 className="text-base">Chapter {index + 1}</h2>
                  </CardTitle>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-chapter-index={index}
                      data-direction={-1}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={`Move chapter ${index + 1} up`}
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-chapter-index={index}
                      data-direction={1}
                      disabled={index === chapters.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={`Move chapter ${index + 1} down`}
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeChapter(index)}
                      aria-label={`Remove chapter ${index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                <Field id={`chapter-${index}-title`} label="Working title">
                  {(props) => (
                    <Input
                      {...props}
                      value={chapter.workingTitle}
                      maxLength={200}
                      onChange={(event) => update(index, { workingTitle: event.target.value })}
                    />
                  )}
                </Field>

                <Field
                  id={`chapter-${index}-topic`}
                  label="Main topic"
                  helper="One sentence on what this chapter covers."
                >
                  {(props) => (
                    <Input
                      {...props}
                      value={chapter.mainTopic}
                      maxLength={500}
                      onChange={(event) => update(index, { mainTopic: event.target.value })}
                    />
                  )}
                </Field>

                <DynamicListField
                  id={`chapter-${index}-points`}
                  label="Key points"
                  helper="The main ideas this chapter needs to make."
                  values={chapter.keyPoints}
                  onChange={(next) => update(index, { keyPoints: next })}
                />

                <Field
                  id={`chapter-${index}-outcome`}
                  label="Reader outcome"
                  helper="What can the reader do after this chapter that they couldn't before?"
                >
                  {(props) => (
                    <Textarea
                      {...props}
                      rows={2}
                      maxLength={500}
                      value={chapter.readerOutcome}
                      onChange={(event) => update(index, { readerOutcome: event.target.value })}
                    />
                  )}
                </Field>

                <Field id={`chapter-${index}-words`} label="Estimated word count">
                  {(props) => (
                    <Input
                      {...props}
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={chapter.estimatedWordCount ?? ""}
                      onChange={(event) =>
                        update(index, { estimatedWordCount: toNumber(event.target.value) })
                      }
                    />
                  )}
                </Field>
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>

      {chapters.length < MAX_CHAPTERS && (
        <Button type="button" variant="outline" onClick={addChapter} className="self-start">
          <Plus className="size-4" aria-hidden="true" />
          Add a chapter
        </Button>
      )}

      <div className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky bottom-0 flex flex-col gap-3 border-t py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <SaveStatusIndicator status={status} />
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={handleBack} disabled={isNavigating}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </Button>
          <Button variant="outline" onClick={handleSaveAndExit} disabled={isNavigating}>
            Save &amp; exit
          </Button>
          <Button onClick={handleContinue} disabled={isNavigating}>
            Save &amp; continue
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
