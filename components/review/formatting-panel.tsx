"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { applyPresetAction, saveFormatProfileAction } from "@/lib/actions/review";

export interface PresetView {
  key: string;
  name: string;
  description: string;
  intendedFor: "ebook" | "print";
}

export interface ProfileView {
  profileName: string;
  presetKey: string | null;
  trimSize: string;
  pageWidth: number | null;
  pageHeight: number | null;
  topMargin: number;
  bottomMargin: number;
  insideMargin: number;
  outsideMargin: number;
  bodyFontFamily: string;
  headingFontFamily: string;
  bodyFontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  paragraphIndent: number;
  chapterStartStyle: string;
  chapterTitleAlignment: string;
  pageNumberPosition: string;
  pageNumberStart: number;
  headerStyle: string | null;
  widowOrphanControl: boolean;
  includeRunningHeaders: boolean;
  includeTableOfContents: boolean;
  includeHyperlinks: boolean;
}

const FONT_CHOICES: [string, string][] = [
  ["serif-default", "Serif (Times)"],
  ["sans-default", "Sans serif (Helvetica)"],
  ["mono-default", "Monospace (Courier)"],
];

/**
 * Formatting choices for the whole book.
 *
 * Presets come first because the important decision — ebook or print — is
 * one most first-time authors do not know they are making. A reflowable
 * ebook has no pages, so margins and page numbers are meaningless in it;
 * a print interior needs a wider inside margin because binding swallows
 * the inner edge. Picking "Clean Ebook" or "Standard Print Draft" settles
 * all of that without the author needing to know any of it.
 *
 * Fonts are a fixed list, not free text: a profile naming a font that
 * only exists on the author's laptop would preview one way and export
 * another.
 */
export function FormattingPanel({
  projectId,
  presets,
  profile,
}: {
  projectId: string;
  presets: PresetView[];
  profile: ProfileView | null;
}) {
  const router = useRouter();
  const [applying, setApplying] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const applyPreset = async (presetKey: string) => {
    setApplying(presetKey);
    setError(null);
    const result = await applyPresetAction({ projectId, presetKey });
    setApplying(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Start from a preset</CardTitle>
          <CardDescription>
            Applying a preset replaces your current settings. You can adjust anything
            afterwards.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {presets.map((preset) => {
              const active = profile?.presetKey === preset.key;
              return (
                <div
                  key={preset.key}
                  className={`rounded-lg border p-4 ${active ? "border-primary bg-primary/5" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-medium">{preset.name}</h3>
                    <Badge variant="outline">
                      {preset.intendedFor === "ebook" ? "Ebook" : "Print"}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-1 text-sm">{preset.description}</p>
                  <Button
                    size="sm"
                    variant={active ? "secondary" : "outline"}
                    className="mt-3"
                    disabled={applying !== null}
                    onClick={() => applyPreset(preset.key)}
                  >
                    {applying === preset.key ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : active ? (
                      <Check className="mr-2 h-4 w-4" />
                    ) : null}
                    {active ? "In use" : "Use this"}
                  </Button>
                </div>
              );
            })}
          </div>
          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {profile ? (
        <ProfileForm projectId={projectId} profile={profile} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No formatting chosen yet</CardTitle>
            <CardDescription>
              Pick a preset above to unlock the detailed settings.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <p className="text-muted-foreground text-xs">
        These sizes and margins match what print-on-demand services commonly ask for, and
        exports are checked against them. Only the retailer can accept a file, so nothing here
        is a guarantee that yours will be approved.
      </p>
    </div>
  );
}

function ProfileForm({ projectId, profile }: { projectId: string; profile: ProfileView }) {
  const router = useRouter();
  const [state, setState] = React.useState(profile);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  // The server is the source of truth: after a preset is applied the page
  // re-renders with new values, and the form has to follow rather than
  // keep showing what was in it before.
  React.useEffect(() => {
    setState(profile);
    setSaved(false);
  }, [profile]);

  const patch = <K extends keyof ProfileView>(key: K, value: ProfileView[K]) => {
    setState((current) => ({ ...current, [key]: value }));
    setSaved(false);
  };

  const reflowable = state.trimSize === "ebook-reflowable";

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await saveFormatProfileAction({ projectId, ...state });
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
        <CardTitle className="text-base">Adjust the details</CardTitle>
        <CardDescription>All measurements are in points (72 to the inch).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="profile-name">Profile name</Label>
          <Input
            id="profile-name"
            value={state.profileName}
            maxLength={80}
            onChange={(event) => patch("profileName", event.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Body font"
            value={state.bodyFontFamily}
            onChange={(value) => patch("bodyFontFamily", value)}
            options={FONT_CHOICES}
          />
          <Select
            label="Heading font"
            value={state.headingFontFamily}
            onChange={(value) => patch("headingFontFamily", value)}
            options={FONT_CHOICES}
          />
          <NumberField
            label="Body size"
            value={state.bodyFontSize}
            min={6}
            max={24}
            step={0.5}
            onChange={(value) => patch("bodyFontSize", value)}
          />
          <NumberField
            label="Line height"
            value={state.lineHeight}
            min={1}
            max={3}
            step={0.05}
            onChange={(value) => patch("lineHeight", value)}
          />
          <NumberField
            label="Space between paragraphs"
            value={state.paragraphSpacing}
            min={0}
            max={48}
            step={1}
            onChange={(value) => patch("paragraphSpacing", value)}
          />
          <NumberField
            label="First-line indent"
            value={state.paragraphIndent}
            min={0}
            max={72}
            step={1}
            onChange={(value) => patch("paragraphIndent", value)}
          />
        </div>

        <fieldset className="space-y-4">
          <legend className="text-sm font-medium">Page layout</legend>
          {reflowable ? (
            <p className="text-muted-foreground text-sm">
              This profile is reflowable, so it has no fixed page. The reader&apos;s device
              decides where pages break — margins and page numbers do not apply.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                label="Top margin"
                value={state.topMargin}
                min={0}
                max={288}
                step={1}
                onChange={(value) => patch("topMargin", value)}
              />
              <NumberField
                label="Bottom margin"
                value={state.bottomMargin}
                min={0}
                max={288}
                step={1}
                onChange={(value) => patch("bottomMargin", value)}
              />
              <NumberField
                label="Inside margin (binding edge)"
                value={state.insideMargin}
                min={0}
                max={288}
                step={1}
                onChange={(value) => patch("insideMargin", value)}
              />
              <NumberField
                label="Outside margin"
                value={state.outsideMargin}
                min={0}
                max={288}
                step={1}
                onChange={(value) => patch("outsideMargin", value)}
              />
              <Select
                label="Page numbers"
                value={state.pageNumberPosition}
                onChange={(value) => patch("pageNumberPosition", value)}
                options={[
                  ["none", "None"],
                  ["bottom-center", "Bottom centre"],
                  ["bottom-outside", "Bottom outside"],
                  ["top-outside", "Top outside"],
                ]}
              />
              <NumberField
                label="First page number"
                value={state.pageNumberStart}
                min={1}
                max={9999}
                step={1}
                onChange={(value) => patch("pageNumberStart", value)}
              />
            </div>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Chapters start"
            value={state.chapterStartStyle}
            onChange={(value) => patch("chapterStartStyle", value)}
            options={[
              ["new-page", "On a new page"],
              ["new-right-page", "On a new right-hand page"],
              ["continuous", "Straight after the last one"],
            ]}
          />
          <Select
            label="Chapter titles"
            value={state.chapterTitleAlignment}
            onChange={(value) => patch("chapterTitleAlignment", value)}
            options={[
              ["left", "Left"],
              ["center", "Centred"],
              ["right", "Right"],
            ]}
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Include</legend>
          <Toggle
            label="Table of contents"
            checked={state.includeTableOfContents}
            onChange={(value) => patch("includeTableOfContents", value)}
          />
          <Toggle
            label="Running headers"
            checked={state.includeRunningHeaders}
            onChange={(value) => patch("includeRunningHeaders", value)}
          />
          {state.includeRunningHeaders ? (
            <div className="space-y-2 pl-6">
              <Label htmlFor="header-text">Header text</Label>
              <Input
                id="header-text"
                value={state.headerStyle ?? ""}
                maxLength={120}
                placeholder="Defaults to your book title"
                onChange={(event) => patch("headerStyle", event.target.value || null)}
              />
              <p className="text-muted-foreground text-xs">
                Shown at the top of every page except the title page.
              </p>
            </div>
          ) : null}
          <Toggle
            label="Clickable links"
            checked={state.includeHyperlinks}
            onChange={(value) => patch("includeHyperlinks", value)}
          />
          <Toggle
            label="Keep stray lines off their own page"
            checked={state.widowOrphanControl}
            onChange={(value) => patch("widowOrphanControl", value)}
          />
        </fieldset>

        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save formatting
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

function Select({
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

function NumberField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const id = React.useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const parsed = Number.parseFloat(event.target.value);
          if (!Number.isFinite(parsed)) return;
          onChange(parsed);
        }}
      />
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
