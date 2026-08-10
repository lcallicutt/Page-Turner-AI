"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveLaunchStrategyAction } from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

const LAUNCH_TYPES: { value: string; label: string; description: string }[] = [
  {
    value: "30_day",
    label: "30-day launch",
    description: "A full month of runway. Steady work — expect a few hours most weeks.",
  },
  {
    value: "14_day",
    label: "14-day launch",
    description: "Two focused weeks. A brisker pace with the same essentials.",
  },
  {
    value: "7_day",
    label: "7-day launch",
    description: "One intense week. Only realistic if your assets are mostly ready.",
  },
  {
    value: "same_day",
    label: "Same-day launch",
    description: "Announce the day it goes live. Minimal build-up, maximum simplicity.",
  },
  {
    value: "evergreen",
    label: "Evergreen",
    description: "No launch day — ongoing promotion from a start date, at your own pace.",
  },
  {
    value: "custom",
    label: "Custom",
    description: "Seed the checklist core and set every date yourself.",
  },
];

const GOALS: { value: string; label: string }[] = [
  { value: "awareness", label: "Awareness" },
  { value: "sales", label: "Sales" },
  { value: "email_list_growth", label: "Email list growth" },
  { value: "reviews", label: "Reviews" },
  { value: "authority", label: "Authority" },
  { value: "lead_generation", label: "Lead generation" },
  { value: "community_growth", label: "Community growth" },
  { value: "client_acquisition", label: "Client acquisition" },
  { value: "custom", label: "Something else" },
];

const CHANNELS: { value: string; label: string }[] = [
  { value: "email", label: "Email" },
  { value: "social", label: "Social media" },
  { value: "outreach", label: "Launch team & outreach" },
  { value: "reviews", label: "Reviews" },
];

export interface StrategyView {
  launchName: string | null;
  launchType: string | null;
  primaryGoal: string | null;
  secondaryGoals: string[];
  selectedChannels: string[];
  targetLaunchDate: string | null;
  launchTimezone: string;
  plannedPublicationDate: string | null;
  launchWindowStart: string | null;
  launchWindowEnd: string | null;
  primaryMarketplace: string;
  primarySalesUrl: string | null;
  backupSalesUrl: string | null;
  audienceSizeEstimate: number | null;
  budgetAmount: number | null;
  budgetCurrency: string;
  strategyNotes: string | null;
  baseUpdatedAt: string | null;
}

/**
 * The launch strategy form. Explicit save with the same concurrency
 * token the metadata form uses: a save from another tab is rejected
 * with a clear message, and a successful save adopts the fresh token.
 */
export function StrategyForm({
  projectId,
  initial,
}: {
  projectId: string;
  initial: StrategyView;
}) {
  const router = useRouter();
  const [state, setState] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const patch = <K extends keyof StrategyView>(key: K, value: StrategyView[K]) => {
    setState((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setSaved(false);
  };

  const text = (value: string) => (value.trim() === "" ? null : value);

  const toggleIn = (list: string[], value: string, max?: number) => {
    if (list.includes(value)) return list.filter((entry) => entry !== value);
    if (max !== undefined && list.length >= max) return list;
    return [...list, value];
  };

  const save = async () => {
    if (!state.launchType || !state.primaryGoal) {
      setError("Choose a launch type and a primary goal before saving.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await saveLaunchStrategyAction({
      projectId,
      launchName: state.launchName,
      launchType: state.launchType,
      primaryGoal: state.primaryGoal,
      secondaryGoals: state.secondaryGoals,
      selectedChannels: state.selectedChannels,
      targetLaunchDate: state.targetLaunchDate,
      launchTimezone: state.launchTimezone || "UTC",
      plannedPublicationDate: state.plannedPublicationDate,
      launchWindowStart: state.launchWindowStart,
      launchWindowEnd: state.launchWindowEnd,
      ...(state.primaryMarketplace.trim()
        ? { primaryMarketplace: state.primaryMarketplace }
        : {}),
      primarySalesUrl: state.primarySalesUrl ?? "",
      backupSalesUrl: state.backupSalesUrl ?? "",
      audienceSizeEstimate: state.audienceSizeEstimate,
      budgetAmount: state.budgetAmount,
      budgetCurrency: state.budgetCurrency || "USD",
      strategyNotes: state.strategyNotes,
      baseUpdatedAt: state.baseUpdatedAt,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // Adopt the server's fresh token so a second save in this session is
    // not rejected against the stale token the form loaded with.
    setState((current) => ({ ...current, baseUpdatedAt: result.data.updatedAt }));
    setDirty(false);
    setSaved(true);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Launch type</legend>
        <p className="text-muted-foreground text-xs">
          Pick the runway that fits your life. These are suggestions with rough time
          expectations — none of them guarantees any outcome.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {LAUNCH_TYPES.map((type) => (
            <label
              key={type.value}
              className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${
                state.launchType === type.value ? "border-primary bg-primary/5" : ""
              }`}
            >
              <input
                type="radio"
                name="launch-type"
                className="mt-1"
                checked={state.launchType === type.value}
                onChange={() => patch("launchType", type.value)}
              />
              <span>
                <span className="font-medium">{type.label}</span>
                <span className="text-muted-foreground block text-xs">{type.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Launch name (optional)">
          <Input
            value={state.launchName ?? ""}
            maxLength={200}
            onChange={(e) => patch("launchName", text(e.target.value))}
          />
        </Field>
        <Field label="Primary goal">
          <select
            className={selectClass}
            value={state.primaryGoal ?? ""}
            onChange={(e) => patch("primaryGoal", e.target.value || null)}
          >
            <option value="">Choose a goal…</option>
            {GOALS.map((goal) => (
              <option key={goal.value} value={goal.value}>
                {goal.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Secondary goals (up to 4)</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          {GOALS.map((goal) => (
            <label key={goal.value} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={state.secondaryGoals.includes(goal.value)}
                onChange={() =>
                  patch("secondaryGoals", toggleIn(state.secondaryGoals, goal.value, 4))
                }
              />
              {goal.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Channels</legend>
        <p className="text-muted-foreground text-xs">
          Only the channels you select count toward readiness — an email-only launch is never
          held back by missing social posts.
        </p>
        <div className="flex flex-wrap gap-3 text-sm">
          {CHANNELS.map((channel) => (
            <label key={channel.value} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={state.selectedChannels.includes(channel.value)}
                onChange={() =>
                  patch("selectedChannels", toggleIn(state.selectedChannels, channel.value))
                }
              />
              {channel.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Field label="Target launch date">
            <Input
              type="date"
              value={state.targetLaunchDate ?? ""}
              onChange={(e) => patch("targetLaunchDate", e.target.value || null)}
            />
          </Field>
          <p className="text-muted-foreground text-xs">
            A date in the past or before publication shows a warning, never a blocker.
          </p>
        </div>
        <Field label="Time zone (IANA name)">
          <Input
            value={state.launchTimezone}
            maxLength={60}
            placeholder="e.g. America/New_York"
            onChange={(e) => patch("launchTimezone", e.target.value)}
          />
        </Field>
        <Field label="Planned publication date">
          <Input
            type="date"
            value={state.plannedPublicationDate ?? ""}
            onChange={(e) => patch("plannedPublicationDate", e.target.value || null)}
          />
        </Field>
        <Field label="Primary marketplace">
          <Input
            value={state.primaryMarketplace}
            maxLength={200}
            placeholder="amazon.com"
            onChange={(e) => patch("primaryMarketplace", e.target.value)}
          />
        </Field>
        <Field label="Launch window start">
          <Input
            type="date"
            value={state.launchWindowStart ?? ""}
            onChange={(e) => patch("launchWindowStart", e.target.value || null)}
          />
        </Field>
        <Field label="Launch window end">
          <Input
            type="date"
            value={state.launchWindowEnd ?? ""}
            onChange={(e) => patch("launchWindowEnd", e.target.value || null)}
          />
        </Field>
        <Field label="Primary sales or listing URL">
          <Input
            type="url"
            value={state.primarySalesUrl ?? ""}
            maxLength={500}
            placeholder="https://…"
            onChange={(e) => patch("primarySalesUrl", text(e.target.value))}
          />
        </Field>
        <Field label="Backup sales URL">
          <Input
            type="url"
            value={state.backupSalesUrl ?? ""}
            maxLength={500}
            placeholder="https://…"
            onChange={(e) => patch("backupSalesUrl", text(e.target.value))}
          />
        </Field>
        <Field label="Audience size estimate (your own number)">
          <Input
            type="number"
            min={0}
            value={state.audienceSizeEstimate ?? ""}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              patch("audienceSizeEstimate", Number.isFinite(parsed) ? parsed : null);
            }}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Budget amount">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={state.budgetAmount ?? ""}
              onChange={(e) => {
                const parsed = Number.parseFloat(e.target.value);
                patch("budgetAmount", Number.isFinite(parsed) ? parsed : null);
              }}
            />
          </Field>
          <Field label="Currency">
            <Input
              value={state.budgetCurrency}
              maxLength={3}
              onChange={(e) => patch("budgetCurrency", e.target.value.toUpperCase())}
            />
          </Field>
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        Zero budget is a decision, not a gap. Nothing here requires paid promotion.
      </p>

      <Field label="Strategy notes">
        <Textarea
          rows={3}
          maxLength={2000}
          value={state.strategyNotes ?? ""}
          onChange={(e) => patch("strategyNotes", text(e.target.value))}
        />
      </Field>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={busy || !dirty}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save strategy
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
