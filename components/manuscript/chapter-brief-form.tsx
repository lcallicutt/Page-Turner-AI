"use client";

import * as React from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveChapterBriefAction } from "@/lib/actions/manuscript";

/**
 * The chapter brief.
 *
 * Explicit save rather than autosave: a brief is a considered statement of
 * intent that the author writes in one sitting, unlike chapter prose where
 * losing a keystroke matters. List fields are line-separated textareas —
 * the simplest input that does not need drag handles or add/remove buttons.
 */

export interface ChapterBriefValues {
  purpose: string;
  keyPointsText: string;
  readerOutcome: string;
  mustIncludeText: string;
  mustAvoidText: string;
  openingHook: string;
  closingTransition: string;
  targetWordCount: string;
  toneNotes: string;
}

export function ChapterBriefForm({
  chapterId,
  initial,
}: {
  chapterId: string;
  initial: ChapterBriefValues;
}) {
  const [values, setValues] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const set = <K extends keyof ChapterBriefValues>(key: K, value: ChapterBriefValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const toList = (text: string) =>
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);

    const target = values.targetWordCount.trim();
    const result = await saveChapterBriefAction({
      chapterId,
      purpose: values.purpose,
      keyPoints: toList(values.keyPointsText),
      readerOutcome: values.readerOutcome,
      mustInclude: toList(values.mustIncludeText),
      mustAvoid: toList(values.mustAvoidText),
      openingHook: values.openingHook,
      closingTransition: values.closingTransition,
      // An empty field means "no target", not zero.
      targetWordCount: target ? Number.parseInt(target, 10) : null,
      toneNotes: values.toneNotes,
    });

    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessage("Brief saved.");
  };

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">What this chapter should do</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field
            id="purpose"
            label="What is this chapter for?"
            hint="One or two sentences. What does the reader come here to get?"
          >
            <Textarea
              id="purpose"
              value={values.purpose}
              onChange={(event) => set("purpose", event.target.value)}
              rows={3}
              maxLength={2000}
            />
          </Field>

          <Field
            id="keyPoints"
            label="Key points to cover"
            hint="One per line, in the order you want them."
          >
            <Textarea
              id="keyPoints"
              value={values.keyPointsText}
              onChange={(event) => set("keyPointsText", event.target.value)}
              rows={4}
            />
          </Field>

          <Field
            id="readerOutcome"
            label="What can the reader do afterwards?"
            hint="The concrete change this chapter produces."
          >
            <Textarea
              id="readerOutcome"
              value={values.readerOutcome}
              onChange={(event) => set("readerOutcome", event.target.value)}
              rows={2}
              maxLength={2000}
            />
          </Field>

          <Field
            id="mustInclude"
            label="Must include"
            hint="One per line. Your stories, your examples, anything non-negotiable."
          >
            <Textarea
              id="mustInclude"
              value={values.mustIncludeText}
              onChange={(event) => set("mustIncludeText", event.target.value)}
              rows={3}
            />
          </Field>

          <Field
            id="mustAvoid"
            label="Must avoid"
            hint="One per line. Claims you won't make, topics you won't touch."
          >
            <Textarea
              id="mustAvoid"
              value={values.mustAvoidText}
              onChange={(event) => set("mustAvoidText", event.target.value)}
              rows={3}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="openingHook" label="How it should open" hint="Optional.">
              <Textarea
                id="openingHook"
                value={values.openingHook}
                onChange={(event) => set("openingHook", event.target.value)}
                rows={2}
                maxLength={2000}
              />
            </Field>
            <Field id="closingTransition" label="How it should close" hint="Optional.">
              <Textarea
                id="closingTransition"
                value={values.closingTransition}
                onChange={(event) => set("closingTransition", event.target.value)}
                rows={2}
                maxLength={2000}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="targetWordCount"
              label="Target length"
              hint="Words. Leave blank to use your default."
            >
              <Input
                id="targetWordCount"
                type="number"
                inputMode="numeric"
                min={100}
                max={50000}
                value={values.targetWordCount}
                onChange={(event) => set("targetWordCount", event.target.value)}
              />
            </Field>
            <Field
              id="toneNotes"
              label="Tone for this chapter"
              hint="Overrides your usual voice."
            >
              <Input
                id="toneNotes"
                value={values.toneNotes}
                onChange={(event) => set("toneNotes", event.target.value)}
                maxLength={2000}
              />
            </Field>
          </div>

          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
          {message ? (
            <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">
              {message}
            </p>
          ) : null}

          <Button type="submit" disabled={busy}>
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save brief
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {hint ? <p className="text-muted-foreground text-sm">{hint}</p> : null}
      {children}
    </div>
  );
}
