"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveMetadataAction } from "@/lib/actions/publishing";

interface Contributor {
  role: string;
  name: string;
}

export interface MetadataView {
  language: string;
  bookTitle: string | null;
  subtitle: string | null;
  seriesName: string | null;
  seriesNumber: number | null;
  editionNumber: number | null;
  authorName: string | null;
  contributors: Contributor[];
  publisherName: string | null;
  imprintName: string | null;
  publicationDate: string | null;
  primaryAudience: string | null;
  minimumReaderAge: number | null;
  maximumReaderAge: number | null;
  adultContentFlag: boolean;
  publicDomainFlag: boolean;
  aiContentDisclosureNotes: string | null;
  metadataNotes: string | null;
  baseUpdatedAt: string | null;
}

const ROLES = [
  "author",
  "editor",
  "illustrator",
  "translator",
  "foreword",
  "photographer",
  "other",
] as const;

/**
 * The retailer-facing metadata form. Explicit save with a concurrency
 * token: the form carries the updatedAt it loaded, and a save from
 * another tab in between is rejected with a clear message rather than
 * silently overwritten.
 */
export function MetadataForm({
  projectId,
  initial,
  manuscriptTitle,
}: {
  projectId: string;
  initial: MetadataView;
  manuscriptTitle: string;
}) {
  const router = useRouter();
  const [state, setState] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const patch = <K extends keyof MetadataView>(key: K, value: MetadataView[K]) => {
    setState((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setSaved(false);
  };

  const text = (value: string) => (value.trim() === "" ? null : value);
  const num = (value: string) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await saveMetadataAction({
      projectId,
      ...state,
      contributors: state.contributors.filter((entry) => entry.name.trim()),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // Adopt the server's fresh token immediately: without this, a second
    // save in the same session would compare against the stale token this
    // form loaded on mount and be rejected as "saved elsewhere" even
    // though nothing else touched the row.
    setState((current) => ({ ...current, baseUpdatedAt: result.data.updatedAt }));
    setDirty(false);
    setSaved(true);
    router.refresh();
  };

  const titleMismatch =
    state.bookTitle !== null &&
    state.bookTitle.trim() !== "" &&
    state.bookTitle.trim() !== manuscriptTitle.trim();

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Language">
          <Input
            value={state.language}
            maxLength={60}
            onChange={(e) => patch("language", e.target.value)}
          />
        </Field>
        <Field label="Book title">
          <Input
            value={state.bookTitle ?? ""}
            maxLength={200}
            onChange={(e) => patch("bookTitle", text(e.target.value))}
          />
        </Field>
        <Field label="Subtitle">
          <Input
            value={state.subtitle ?? ""}
            maxLength={200}
            onChange={(e) => patch("subtitle", text(e.target.value))}
          />
        </Field>
        <Field label="Author name">
          <Input
            value={state.authorName ?? ""}
            maxLength={120}
            onChange={(e) => patch("authorName", text(e.target.value))}
          />
        </Field>
        <Field label="Series name">
          <Input
            value={state.seriesName ?? ""}
            maxLength={200}
            onChange={(e) => patch("seriesName", text(e.target.value))}
          />
        </Field>
        <Field label="Series number">
          <Input
            type="number"
            min={1}
            max={999}
            value={state.seriesNumber ?? ""}
            onChange={(e) => patch("seriesNumber", num(e.target.value))}
          />
        </Field>
        <Field label="Edition number">
          <Input
            type="number"
            min={1}
            max={99}
            value={state.editionNumber ?? ""}
            onChange={(e) => patch("editionNumber", num(e.target.value))}
          />
        </Field>
        <Field label="Publisher">
          <Input
            value={state.publisherName ?? ""}
            maxLength={200}
            onChange={(e) => patch("publisherName", text(e.target.value))}
          />
        </Field>
        <Field label="Imprint">
          <Input
            value={state.imprintName ?? ""}
            maxLength={200}
            onChange={(e) => patch("imprintName", text(e.target.value))}
          />
        </Field>
        <Field label="Planned publication date">
          <Input
            type="date"
            value={state.publicationDate ?? ""}
            onChange={(e) => patch("publicationDate", e.target.value || null)}
          />
        </Field>
        <Field label="Primary audience">
          <Input
            value={state.primaryAudience ?? ""}
            maxLength={600}
            onChange={(e) => patch("primaryAudience", text(e.target.value))}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Min reader age">
            <Input
              type="number"
              min={0}
              max={120}
              value={state.minimumReaderAge ?? ""}
              onChange={(e) => patch("minimumReaderAge", num(e.target.value))}
            />
          </Field>
          <Field label="Max reader age">
            <Input
              type="number"
              min={0}
              max={120}
              value={state.maximumReaderAge ?? ""}
              onChange={(e) => patch("maximumReaderAge", num(e.target.value))}
            />
          </Field>
        </div>
      </div>

      {titleMismatch ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          The publishing title differs from the manuscript title (&ldquo;{manuscriptTitle}
          &rdquo;). That can be deliberate — publishing under a different title is a decision —
          but check it is not a typo. Nothing is synced automatically in either direction.
        </p>
      ) : null}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Contributors</legend>
        <p className="text-muted-foreground text-xs">
          Real people and real roles only. Nothing is filled in for you.
        </p>
        {state.contributors.map((entry, index) => (
          <div key={index} className="flex items-center gap-2">
            <select
              aria-label={`Contributor ${index + 1} role`}
              value={entry.role}
              onChange={(e) =>
                patch(
                  "contributors",
                  state.contributors.map((c, i) =>
                    i === index ? { ...c, role: e.target.value } : c,
                  ),
                )
              }
              className="border-input bg-background h-9 rounded-md border px-2 text-sm"
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            <Input
              aria-label={`Contributor ${index + 1} name`}
              value={entry.name}
              maxLength={120}
              onChange={(e) =>
                patch(
                  "contributors",
                  state.contributors.map((c, i) =>
                    i === index ? { ...c, name: e.target.value } : c,
                  ),
                )
              }
            />
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Remove contributor ${index + 1}`}
              onClick={() =>
                patch(
                  "contributors",
                  state.contributors.filter((_, i) => i !== index),
                )
              }
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          disabled={state.contributors.length >= 10}
          onClick={() =>
            patch("contributors", [...state.contributors, { role: "author", name: "" }])
          }
        >
          <Plus className="mr-2 h-4 w-4" />
          Add a contributor
        </Button>
      </fieldset>

      <div className="space-y-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={state.adultContentFlag}
            onChange={(e) => patch("adultContentFlag", e.target.checked)}
          />
          Contains adult content
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={state.publicDomainFlag}
            onChange={(e) => patch("publicDomainFlag", e.target.checked)}
          />
          This is a public-domain work
        </label>
      </div>

      <Field label="AI-content disclosure notes">
        <Textarea
          rows={3}
          maxLength={2000}
          value={state.aiContentDisclosureNotes ?? ""}
          onChange={(e) => patch("aiContentDisclosureNotes", text(e.target.value))}
          placeholder="Your own record of how you will answer Amazon's AI-content questions. What must be disclosed is Amazon's current policy to define — this note is not a legal conclusion."
        />
      </Field>
      <Field label="Internal notes">
        <Textarea
          rows={2}
          maxLength={2000}
          value={state.metadataNotes ?? ""}
          onChange={(e) => patch("metadataNotes", text(e.target.value))}
        />
      </Field>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={busy || !dirty}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save metadata
        </Button>
        <span aria-live="polite" className="text-muted-foreground text-sm">
          {busy ? "Saving…" : dirty ? "Unsaved changes" : saved ? "Saved" : ""}
        </span>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<{ id?: string }>, { id })
        : children}
    </div>
  );
}
