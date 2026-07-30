"use client";

import * as React from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { saveWritingProfileAction } from "@/lib/actions/manuscript";

/**
 * The writing voice.
 *
 * Every setting is a choice from a fixed list, which is what lets the
 * prompt layer turn it into an instruction we wrote. The two free-text
 * fields go into the prompt as delimited data, never as instructions.
 *
 * There is deliberately no "write like <author>" field. Imitating a
 * specific living writer is out of scope, and the way to keep it out of
 * scope is to give it nowhere to be typed.
 */

const CHOICES = {
  person: [
    { value: "second", label: "Speak to the reader (you)" },
    { value: "first", label: "Speak as yourself (I, we)" },
    { value: "third", label: "Describe the reader (they)" },
  ],
  formality: [
    { value: "conversational", label: "Conversational" },
    { value: "balanced", label: "Friendly but composed" },
    { value: "professional", label: "Professional" },
    { value: "academic", label: "Formal" },
  ],
  readingLevel: [
    { value: "general", label: "General adult reader" },
    { value: "beginner", label: "Complete beginner" },
    { value: "intermediate", label: "Knows the basics" },
    { value: "advanced", label: "Expert" },
  ],
  intensity: [
    { value: "none", label: "None" },
    { value: "light", label: "A little" },
    { value: "moderate", label: "A fair amount" },
    { value: "heavy", label: "A lot" },
  ],
} as const;

export interface WritingProfileValues {
  person: string;
  formality: string;
  humor: string;
  storytelling: string;
  dataUse: string;
  readingLevel: string;
  useExamples: boolean;
  useAnalogies: boolean;
  useActionPrompts: boolean;
  defaultChapterWordTarget: string;
  styleNotes: string;
  avoidNotes: string;
}

export function WritingProfileForm({
  projectId,
  initial,
}: {
  projectId: string;
  initial: WritingProfileValues;
}) {
  const [values, setValues] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const set = <K extends keyof WritingProfileValues>(
    key: K,
    value: WritingProfileValues[K],
  ) => setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);

    const result = await saveWritingProfileAction({
      projectId,
      person: values.person,
      formality: values.formality,
      humor: values.humor,
      storytelling: values.storytelling,
      dataUse: values.dataUse,
      readingLevel: values.readingLevel,
      useExamples: values.useExamples,
      useAnalogies: values.useAnalogies,
      useActionPrompts: values.useActionPrompts,
      defaultChapterWordTarget: Number.parseInt(values.defaultChapterWordTarget, 10) || 2000,
      styleNotes: values.styleNotes,
      avoidNotes: values.avoidNotes,
    });

    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessage("Writing voice saved.");
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Voice</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Choice
            id="person"
            label="Who is the book talking to?"
            options={CHOICES.person}
            value={values.person}
            onChange={(value) => set("person", value)}
          />
          <Choice
            id="formality"
            label="How formal?"
            options={CHOICES.formality}
            value={values.formality}
            onChange={(value) => set("formality", value)}
          />
          <Choice
            id="readingLevel"
            label="Who is reading it?"
            options={CHOICES.readingLevel}
            value={values.readingLevel}
            onChange={(value) => set("readingLevel", value)}
          />
          <div className="space-y-1.5">
            <Label htmlFor="wordTarget">Default chapter length</Label>
            <Input
              id="wordTarget"
              type="number"
              inputMode="numeric"
              min={100}
              max={50000}
              value={values.defaultChapterWordTarget}
              onChange={(event) => set("defaultChapterWordTarget", event.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ingredients</CardTitle>
          <CardDescription>How much of each should the writing use?</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Choice
              id="humor"
              label="Humour"
              options={CHOICES.intensity}
              value={values.humor}
              onChange={(value) => set("humor", value)}
            />
            <Choice
              id="storytelling"
              label="Storytelling"
              options={CHOICES.intensity}
              value={values.storytelling}
              onChange={(value) => set("storytelling", value)}
            />
            <Choice
              id="dataUse"
              label="Data and evidence"
              options={CHOICES.intensity}
              value={values.dataUse}
              onChange={(value) => set("dataUse", value)}
            />
          </div>

          <div className="space-y-2">
            <Toggle
              id="useExamples"
              label="Include concrete worked examples"
              checked={values.useExamples}
              onChange={(checked) => set("useExamples", checked)}
            />
            <Toggle
              id="useAnalogies"
              label="Use analogies to explain hard ideas"
              checked={values.useAnalogies}
              onChange={(checked) => set("useAnalogies", checked)}
            />
            <Toggle
              id="useActionPrompts"
              label="End sections with something the reader can do"
              checked={values.useActionPrompts}
              onChange={(checked) => set("useActionPrompts", checked)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">In your words</CardTitle>
          <CardDescription>
            Anything the settings above don&apos;t capture. Describe the voice you want rather
            than naming an author to copy — imitating a specific living writer isn&apos;t
            something this will do.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="styleNotes">How your writing should feel</Label>
            <Textarea
              id="styleNotes"
              value={values.styleNotes}
              onChange={(event) => set("styleNotes", event.target.value)}
              rows={4}
              maxLength={1500}
              placeholder="e.g. Short paragraphs. No corporate language. Always give the reader the exact words to use."
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="avoidNotes">Words and habits to avoid</Label>
            <Textarea
              id="avoidNotes"
              value={values.avoidNotes}
              onChange={(event) => set("avoidNotes", event.target.value)}
              rows={3}
              maxLength={1500}
              placeholder="e.g. Never say 'unlock', 'game-changer', or 'in today's fast-paced world'."
            />
          </div>

          {error ? (
            <p role="alert" className="text-sm text-destructive">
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
            Save writing voice
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

function Choice({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Toggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-3 text-sm">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4"
      />
      {label}
    </label>
  );
}
