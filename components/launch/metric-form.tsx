"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordLaunchMetricAction } from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

const METRIC_TYPES: [string, string][] = [
  ["sales", "Sales"],
  ["downloads", "Downloads"],
  ["page_reads", "Page reads"],
  ["reviews", "Reviews"],
  ["ratings", "Ratings"],
  ["email_sent", "Emails sent"],
  ["email_opens", "Email opens"],
  ["email_clicks", "Email clicks"],
  ["subscribers", "New subscribers"],
  ["followers", "New followers"],
  ["leads", "Leads"],
  ["website_visits", "Website visits"],
  ["podcast_mentions", "Podcast mentions"],
];

/** Record one number from the author's own dashboards. Always a manual entry. */
export function MetricForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [metricDate, setMetricDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [metricType, setMetricType] = React.useState("sales");
  const [customType, setCustomType] = React.useState("");
  const [value, setValue] = React.useState("");
  const [unit, setUnit] = React.useState("count");
  const [sourceUrl, setSourceUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const record = async () => {
    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed)) {
      setError("Enter the number you read from your own dashboard.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await recordLaunchMetricAction({
      projectId,
      metricDate,
      metricType: metricType === "custom" ? customType : metricType,
      metricValue: parsed,
      metricUnit: unit || "count",
      sourceUrl,
      notes: notes || null,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setValue("");
    setNotes("");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date">
          <Input
            type="date"
            value={metricDate}
            onChange={(e) => setMetricDate(e.target.value)}
          />
        </Field>
        <Field label="Metric">
          <select
            className={selectClass}
            value={metricType}
            onChange={(e) => setMetricType(e.target.value)}
          >
            {METRIC_TYPES.map(([entry, label]) => (
              <option key={entry} value={entry}>
                {label}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </Field>
        {metricType === "custom" ? (
          <Field label="Custom metric (letters, numbers, dashes)">
            <Input
              value={customType}
              maxLength={60}
              placeholder="e.g. workshop_signups"
              onChange={(e) => setCustomType(e.target.value)}
            />
          </Field>
        ) : null}
        <Field label="Value (manual entry from your own dashboard)">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <Field label="Unit">
          <select
            className={selectClass}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          >
            <option value="count">Count</option>
            <option value="currency">Currency</option>
            <option value="percent">Percent</option>
          </select>
        </Field>
        <Field label="Source link (optional)">
          <Input
            type="url"
            value={sourceUrl}
            maxLength={500}
            placeholder="https://…"
            onChange={(e) => setSourceUrl(e.target.value)}
          />
        </Field>
        <Field label="Notes (optional)">
          <Input value={notes} maxLength={600} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <Button
        size="sm"
        onClick={record}
        disabled={
          busy || value.trim() === "" || (metricType === "custom" && customType.trim() === "")
        }
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Record metric
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
