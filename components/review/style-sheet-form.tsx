"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";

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
import { saveStyleSheetAction } from "@/lib/actions/review";

export interface StyleSheetView {
  preferredTerms: { preferred: string; instead_of: string[]; note?: string }[];
  prohibitedTerms: string[];
  capitalizationRules: { term: string; correct: string }[];
  hyphenationRules: { term: string; correct: string }[];
  acronymRules: { acronym: string; expansion: string; expand_on_first_use: boolean }[];
  numberStyle: string;
  pointOfView: string;
  contractionPreference: string;
  headingStyle: string;
  customRules: string;
}

const MAX_RULES = 50;

/**
 * The book's house style.
 *
 * These rules do two jobs: the deterministic consistency checks read them
 * directly, and AI reviews receive them as data so a consistency pass
 * knows what *this* book calls things rather than guessing at a house
 * style it was never told about.
 */
export function StyleSheetForm({
  projectId,
  initial,
}: {
  projectId: string;
  initial: StyleSheetView;
}) {
  const router = useRouter();
  const [state, setState] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const patch = <K extends keyof StyleSheetView>(key: K, value: StyleSheetView[K]) => {
    setState((current) => ({ ...current, [key]: value }));
    setSaved(false);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await saveStyleSheetAction({
      projectId,
      // Blank rows are dropped rather than rejected: an author who added a
      // row and changed their mind should not be shown a validation error.
      preferredTerms: state.preferredTerms
        .filter((rule) => rule.preferred.trim())
        .map((rule) => ({
          preferred: rule.preferred.trim(),
          instead_of: rule.instead_of.filter((term) => term.trim()),
        })),
      prohibitedTerms: state.prohibitedTerms.filter((term) => term.trim()),
      capitalizationRules: state.capitalizationRules.filter(
        (rule) => rule.term.trim() && rule.correct.trim(),
      ),
      hyphenationRules: state.hyphenationRules.filter(
        (rule) => rule.term.trim() && rule.correct.trim(),
      ),
      acronymRules: state.acronymRules.filter(
        (rule) => rule.acronym.trim() && rule.expansion.trim(),
      ),
      numberStyle: state.numberStyle,
      pointOfView: state.pointOfView,
      contractionPreference: state.contractionPreference,
      headingStyle: state.headingStyle,
      customRules: state.customRules.trim(),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSaved(true);
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your book&apos;s house style</CardTitle>
        <CardDescription>
          Consistency checks use these. Leave anything blank that you have no opinion about — an
          empty rule is better than a guessed one.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            label="Numbers"
            value={state.numberStyle}
            onChange={(value) => patch("numberStyle", value)}
            options={[
              ["spell-out-under-ten", "Spell out under ten"],
              ["numerals", "Always numerals"],
              ["mixed", "No fixed rule"],
            ]}
          />
          <Choice
            label="Point of view"
            value={state.pointOfView}
            onChange={(value) => patch("pointOfView", value)}
            options={[
              ["first", "First person (I)"],
              ["second", "Second person (you)"],
              ["third", "Third person"],
            ]}
          />
          <Choice
            label="Contractions"
            value={state.contractionPreference}
            onChange={(value) => patch("contractionPreference", value)}
            options={[
              ["use", "Use them"],
              ["avoid", "Avoid them"],
              ["no-preference", "No preference"],
            ]}
          />
          <Choice
            label="Headings"
            value={state.headingStyle}
            onChange={(value) => patch("headingStyle", value)}
            options={[
              ["title-case", "Title Case"],
              ["sentence-case", "Sentence case"],
            ]}
          />
        </div>

        <PairList
          title="Preferred terms"
          hint="What you call something, and what you do not."
          leftLabel="Use"
          rightLabel="Instead of"
          rows={state.preferredTerms.map((rule) => ({
            left: rule.preferred,
            right: rule.instead_of.join(", "),
          }))}
          onChange={(rows) =>
            patch(
              "preferredTerms",
              rows.map((row) => ({
                preferred: row.left,
                instead_of: row.right
                  .split(",")
                  .map((term) => term.trim())
                  .filter(Boolean)
                  .slice(0, 10),
              })),
            )
          }
        />

        <PairList
          title="Capitalization"
          hint="Words whose capitalization you have settled."
          leftLabel="Term"
          rightLabel="Written as"
          rows={state.capitalizationRules.map((rule) => ({
            left: rule.term,
            right: rule.correct,
          }))}
          onChange={(rows) =>
            patch(
              "capitalizationRules",
              rows.map((row) => ({ term: row.left, correct: row.right })),
            )
          }
        />

        <PairList
          title="Hyphenation"
          hint="For example, ebook rather than e-book."
          leftLabel="Term"
          rightLabel="Written as"
          rows={state.hyphenationRules.map((rule) => ({
            left: rule.term,
            right: rule.correct,
          }))}
          onChange={(rows) =>
            patch(
              "hyphenationRules",
              rows.map((row) => ({ term: row.left, correct: row.right })),
            )
          }
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Acronyms</legend>
          <p className="text-muted-foreground text-xs">
            What each one stands for, and whether the first use should spell it out.
          </p>
          {state.acronymRules.map((rule, index) => (
            <div key={index} className="flex flex-wrap items-center gap-2">
              <Input
                aria-label={`Acronym ${index + 1}`}
                placeholder="ROI"
                className="w-28"
                value={rule.acronym}
                maxLength={40}
                onChange={(event) =>
                  patch(
                    "acronymRules",
                    state.acronymRules.map((entry, i) =>
                      i === index ? { ...entry, acronym: event.target.value } : entry,
                    ),
                  )
                }
              />
              <Input
                aria-label={`Acronym ${index + 1} expansion`}
                placeholder="return on investment"
                className="min-w-40 flex-1"
                value={rule.expansion}
                maxLength={200}
                onChange={(event) =>
                  patch(
                    "acronymRules",
                    state.acronymRules.map((entry, i) =>
                      i === index ? { ...entry, expansion: event.target.value } : entry,
                    ),
                  )
                }
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={rule.expand_on_first_use}
                  onChange={(event) =>
                    patch(
                      "acronymRules",
                      state.acronymRules.map((entry, i) =>
                        i === index
                          ? { ...entry, expand_on_first_use: event.target.checked }
                          : entry,
                      ),
                    )
                  }
                />
                Spell out first use
              </label>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Remove acronym ${index + 1}`}
                onClick={() =>
                  patch(
                    "acronymRules",
                    state.acronymRules.filter((_, i) => i !== index),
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
            disabled={state.acronymRules.length >= MAX_RULES}
            onClick={() =>
              patch("acronymRules", [
                ...state.acronymRules,
                { acronym: "", expansion: "", expand_on_first_use: true },
              ])
            }
          >
            <Plus className="mr-2 h-4 w-4" />
            Add an acronym
          </Button>
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="prohibited">Words to avoid</Label>
          <Input
            id="prohibited"
            value={state.prohibitedTerms.join(", ")}
            placeholder="synergy, leverage, utilize"
            onChange={(event) =>
              patch(
                "prohibitedTerms",
                event.target.value
                  .split(",")
                  .map((term) => term.trim())
                  .filter(Boolean)
                  .slice(0, MAX_RULES),
              )
            }
          />
          <p className="text-muted-foreground text-xs">Comma separated.</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="custom-rules">Anything else</Label>
          <Textarea
            id="custom-rules"
            rows={4}
            maxLength={2000}
            value={state.customRules}
            placeholder="Serial commas. Never start a chapter with a quotation."
            onChange={(event) => patch("customRules", event.target.value)}
          />
        </div>

        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save style sheet
          </Button>
          <span aria-live="polite" className="text-muted-foreground text-sm">
            {saved ? "Saved" : ""}
          </span>
        </div>

        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Choice({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  const id = React.useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </div>
  );
}

interface Row {
  left: string;
  right: string;
}

function PairList({
  title,
  hint,
  leftLabel,
  rightLabel,
  rows,
  onChange,
}: {
  title: string;
  hint: string;
  leftLabel: string;
  rightLabel: string;
  rows: Row[];
  onChange: (rows: Row[]) => void;
}) {
  const update = (index: number, next: Partial<Row>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...next } : row)));

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{title}</legend>
      <p className="text-muted-foreground text-xs">{hint}</p>
      {rows.map((row, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            aria-label={`${title} — ${leftLabel} ${index + 1}`}
            placeholder={leftLabel}
            value={row.left}
            maxLength={80}
            onChange={(event) => update(index, { left: event.target.value })}
          />
          <Input
            aria-label={`${title} — ${rightLabel} ${index + 1}`}
            placeholder={rightLabel}
            value={row.right}
            maxLength={200}
            onChange={(event) => update(index, { right: event.target.value })}
          />
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Remove ${title} rule ${index + 1}`}
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        disabled={rows.length >= MAX_RULES}
        onClick={() => onChange([...rows, { left: "", right: "" }])}
      >
        <Plus className="mr-2 h-4 w-4" />
        Add a rule
      </Button>
    </fieldset>
  );
}
