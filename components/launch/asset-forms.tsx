"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveLaunchAssetAction } from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

const ASSET_STATUSES: [string, string][] = [
  ["missing", "Missing"],
  ["planned", "Planned"],
  ["drafting", "Drafting"],
  ["ready", "Ready"],
  ["approved", "Approved"],
  ["outdated", "Outdated"],
  ["not_applicable", "Not applicable"],
];

const SUGGESTED_TYPES: [string, string][] = [
  ["ebook_cover", "Ebook cover"],
  ["print_cover", "Print cover"],
  ["cover_3d_mockup", "3D cover mockup"],
  ["author_bio", "Author bio"],
  ["author_photo", "Author photo"],
  ["short_description", "Short description"],
  ["long_description", "Long description"],
  ["quote_graphic", "Quote graphic"],
  ["excerpt_graphic", "Excerpt graphic"],
  ["cover_reveal_graphic", "Cover-reveal graphic"],
  ["countdown_graphic", "Countdown graphic"],
  ["launch_day_graphic", "Launch-day graphic"],
  ["social_banner", "Social banner"],
  ["email_header", "Email header"],
  ["press_kit", "Press kit"],
  ["media_one_sheet", "Media one-sheet"],
  ["book_trailer", "Book trailer"],
  ["sales_page", "Sales page"],
  ["review_copy_pdf", "Review copy PDF"],
];

/** Edit one existing asset record: status, link, platform, notes. */
export function AssetEditor({
  projectId,
  asset,
}: {
  projectId: string;
  asset: {
    id: string;
    assetType: string;
    title: string;
    status: string;
    externalUrl: string | null;
    platform: string | null;
    notes: string | null;
  };
}) {
  const router = useRouter();
  const [status, setStatus] = React.useState(asset.status);
  const [url, setUrl] = React.useState(asset.externalUrl ?? "");
  const [platform, setPlatform] = React.useState(asset.platform ?? "");
  const [notes, setNotes] = React.useState(asset.notes ?? "");
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    const result = await saveLaunchAssetAction({
      projectId,
      assetId: asset.id,
      assetType: asset.assetType,
      title: asset.title,
      status,
      externalUrl: url,
      platform: platform || null,
      notes: notes || null,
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
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Status">
          <select
            className={selectClass}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {ASSET_STATUSES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Link (where it lives)">
          <Input
            type="url"
            value={url}
            maxLength={500}
            placeholder="https://…"
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <Field label="Platform (optional)">
          <Input
            value={platform}
            maxLength={200}
            onChange={(e) => setPlatform(e.target.value)}
          />
        </Field>
        <Field label="Notes">
          <Input value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={save} disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save asset
        </Button>
        <span aria-live="polite" className="text-muted-foreground text-xs">
          {busy ? "Saving…" : saved ? "Saved" : ""}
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

/** Add a new asset tracking record — a state and a link, no upload required. */
export function AssetForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [assetType, setAssetType] = React.useState("ebook_cover");
  const [customType, setCustomType] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [status, setStatus] = React.useState("planned");
  const [url, setUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    setError(null);
    const result = await saveLaunchAssetAction({
      projectId,
      assetType: assetType === "custom" ? customType : assetType,
      title,
      status,
      externalUrl: url,
      notes: notes || null,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTitle("");
    setUrl("");
    setNotes("");
    setCustomType("");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Asset type">
          <select
            className={selectClass}
            value={assetType}
            onChange={(e) => setAssetType(e.target.value)}
          >
            {SUGGESTED_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </Field>
        {assetType === "custom" ? (
          <Field label="Custom type (letters, numbers, dashes)">
            <Input
              value={customType}
              maxLength={60}
              placeholder="e.g. bookmark_design"
              onChange={(e) => setCustomType(e.target.value)}
            />
          </Field>
        ) : null}
        <Field label="Title">
          <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Status">
          <select
            className={selectClass}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {ASSET_STATUSES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Link (optional)">
          <Input
            type="url"
            value={url}
            maxLength={500}
            placeholder="https://…"
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <Textarea
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      <Button
        size="sm"
        onClick={add}
        disabled={busy || title.trim() === "" || (assetType === "custom" && !customType.trim())}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Add asset
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
