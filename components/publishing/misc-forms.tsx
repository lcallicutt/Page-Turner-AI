"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  recordProofEventAction,
  saveIsbnDecisionAction,
  saveListingVerificationAction,
  selectExportAction,
  updateProfileAction,
  verifyFilesAction,
} from "@/lib/actions/publishing";

/** Small client forms for the ISBN, files, proof, listing, and profile pages. */

export function IsbnForm({
  projectId,
  format,
  initial,
}: {
  projectId: string;
  format: "ebook" | "paperback";
  initial: {
    isbnOption: string;
    isbnValue: string | null;
    provider: string | null;
    ownershipName: string | null;
    decisionNotes: string | null;
    status: string;
  } | null;
}) {
  const router = useRouter();
  const [option, setOption] = React.useState(initial?.isbnOption ?? "undecided");
  const [value, setValue] = React.useState(initial?.isbnValue ?? "");
  const [owner, setOwner] = React.useState(initial?.ownershipName ?? "");
  const [notes, setNotes] = React.useState(initial?.decisionNotes ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const save = async (markVerified: boolean) => {
    setBusy(true);
    setError(null);
    const result = await saveIsbnDecisionAction({
      projectId,
      format,
      isbnOption: option,
      isbnValue: option === "own_isbn" && value.trim() ? value.trim() : null,
      ownershipName: owner.trim() || null,
      decisionNotes: notes.trim() || null,
      markVerified,
    });
    setBusy(false);
    if (!result.ok) setError(result.error);
    else router.refresh();
  };

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center gap-2">
        <h3 className="font-medium capitalize">{format}</h3>
        {initial ? <Badge variant="secondary">{initial.status}</Badge> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`isbn-option-${format}`}>Decision</Label>
          <select
            id={`isbn-option-${format}`}
            value={option}
            onChange={(e) => setOption(e.target.value)}
            className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
          >
            <option value="undecided">Undecided</option>
            <option value="not_required">No ISBN required</option>
            <option value="free_platform_isbn">Free platform ISBN</option>
            <option value="own_isbn">My own ISBN</option>
          </select>
        </div>
        {option === "own_isbn" ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`isbn-value-${format}`}>ISBN</Label>
              <Input
                id={`isbn-value-${format}`}
                value={value}
                maxLength={17}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`isbn-owner-${format}`}>Registered owner / imprint</Label>
              <Input
                id={`isbn-owner-${format}`}
                value={owner}
                maxLength={120}
                onChange={(e) => setOwner(e.target.value)}
              />
            </div>
          </>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`isbn-notes-${format}`}>Notes</Label>
        <Textarea
          id={`isbn-notes-${format}`}
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => save(false)}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save decision
        </Button>
        {option === "own_isbn" && value.trim() ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => save(true)}>
            <Check className="mr-2 h-4 w-4" />I verified this against my records
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SelectExportButton({
  projectId,
  exportId,
  selected,
}: {
  projectId: string;
  exportId: string;
  selected: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "outline"}
      disabled={busy || selected}
      onClick={async () => {
        setBusy(true);
        const result = await selectExportAction({ projectId, exportId });
        setBusy(false);
        if (result.ok) router.refresh();
      }}
    >
      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
      {selected ? "Selected for upload" : "Use for upload"}
    </Button>
  );
}

export function VerifyChecklist({
  projectId,
  target,
  items,
  verifiedAt,
}: {
  projectId: string;
  target: "manuscript" | "cover";
  items: string[];
  verifiedAt: string | null;
}) {
  const router = useRouter();
  const [checked, setChecked] = React.useState<Set<number>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const allChecked = checked.size === items.length;

  return (
    <div className="space-y-2">
      <ul className="space-y-1 text-sm">
        {items.map((item, index) => (
          <li key={index}>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={checked.has(index)}
                onChange={(event) => {
                  const next = new Set(checked);
                  if (event.target.checked) next.add(index);
                  else next.delete(index);
                  setChecked(next);
                }}
              />
              {item}
            </label>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          disabled={busy || !allChecked}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const result = await verifyFilesAction({ projectId, target });
            setBusy(false);
            if (!result.ok) setError(result.error);
            else router.refresh();
          }}
        >
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Check className="mr-2 h-4 w-4" />
          )}
          I checked all of these
        </Button>
        <span className="text-muted-foreground text-xs" aria-live="polite">
          {verifiedAt
            ? `Verified ${new Date(verifiedAt).toLocaleDateString()}`
            : "Not verified yet"}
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

const PROOF_EVENTS: [string, string][] = [
  ["preview_reviewed", "Digital preview reviewed"],
  ["proof_ordered", "Proof copy ordered"],
  ["proof_received", "Proof copy received"],
  ["corrections_required", "Corrections required"],
  ["resubmitted", "Resubmitted after corrections"],
  ["upload_started", "Upload started"],
  ["upload_completed", "Upload completed"],
];

export function ProofRecorder({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [eventType, setEventType] = React.useState("preview_reviewed");
  const [description, setDescription] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="proof-event">What happened</Label>
          <select
            id="proof-event"
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
          >
            {PROOF_EVENTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="proof-notes">
            Notes — issues found, pages affected, action taken
          </Label>
          <Textarea
            id="proof-notes"
            rows={2}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await recordProofEventAction({
            projectId,
            eventType,
            description: description.trim() || undefined,
          });
          setBusy(false);
          if (!result.ok) setError(result.error);
          else {
            setDescription("");
            router.refresh();
          }
        }}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Record it
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const LISTING_FLAGS: [string, string][] = [
  ["titleVerified", "Title"],
  ["subtitleVerified", "Subtitle"],
  ["authorVerified", "Author"],
  ["coverVerified", "Cover"],
  ["descriptionVerified", "Description"],
  ["priceVerified", "Price"],
  ["formatVerified", "Format availability"],
  ["categoriesVerified", "Categories"],
  ["sampleVerified", "Look-inside sample"],
];

export function ListingVerificationForm({
  projectId,
  initial,
}: {
  projectId: string;
  initial: {
    [key: string]: boolean | string | null | undefined;
    listingUrl?: string | null;
    asinOrIdentifier?: string | null;
    notes?: string | null;
  };
}) {
  const router = useRouter();
  const [flags, setFlags] = React.useState<Record<string, boolean>>(
    Object.fromEntries(LISTING_FLAGS.map(([key]) => [key, Boolean(initial[key])])),
  );
  const [listingUrl, setListingUrl] = React.useState(initial.listingUrl ?? "");
  const [asin, setAsin] = React.useState(initial.asinOrIdentifier ?? "");
  const [notes, setNotes] = React.useState(initial.notes ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="listing-url">Listing URL</Label>
          <Input
            id="listing-url"
            value={listingUrl}
            maxLength={500}
            placeholder="https://www.amazon.com/dp/…"
            onChange={(e) => setListingUrl(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-asin">ASIN or identifier</Label>
          <Input
            id="listing-asin"
            value={asin}
            maxLength={40}
            onChange={(e) => setAsin(e.target.value)}
          />
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">
          Open the live page and tick what you personally confirmed
        </legend>
        <div className="grid gap-1 text-sm sm:grid-cols-2">
          {LISTING_FLAGS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={flags[key]}
                onChange={(event) => setFlags({ ...flags, [key]: event.target.checked })}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="listing-notes">Notes</Label>
        <Textarea
          id="listing-notes"
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await saveListingVerificationAction({
            projectId,
            marketplace: "amazon.com",
            listingUrl: listingUrl.trim() || null,
            asinOrIdentifier: asin.trim() || null,
            notes: notes.trim() || null,
            titleVerified: flags.titleVerified,
            subtitleVerified: flags.subtitleVerified,
            authorVerified: flags.authorVerified,
            descriptionVerified: flags.descriptionVerified,
            coverVerified: flags.coverVerified,
            priceVerified: flags.priceVerified,
            formatVerified: flags.formatVerified,
            categoriesVerified: flags.categoriesVerified,
            sampleVerified: flags.sampleVerified,
          });
          setBusy(false);
          if (!result.ok) setError(result.error);
          else router.refresh();
        }}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Save verification
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ProfileDatesForm({
  projectId,
  initial,
}: {
  projectId: string;
  initial: {
    plannedPublishDate: string | null;
    actualPublishDate: string | null;
    liveListingUrl: string | null;
    publishingStatus: string;
  };
}) {
  const router = useRouter();
  const [planned, setPlanned] = React.useState(initial.plannedPublishDate ?? "");
  const [actual, setActual] = React.useState(initial.actualPublishDate ?? "");
  const [url, setUrl] = React.useState(initial.liveListingUrl ?? "");
  const [status, setStatus] = React.useState(initial.publishingStatus);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="planned-date">Planned publish date</Label>
          <Input
            id="planned-date"
            type="date"
            value={planned}
            onChange={(e) => setPlanned(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="actual-date">Actual publish date</Label>
          <Input
            id="actual-date"
            type="date"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="live-url">Live listing URL</Label>
          <Input
            id="live-url"
            value={url}
            maxLength={500}
            placeholder="https://www.amazon.com/dp/…"
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pub-status">Status, as you recorded it</Label>
          <select
            id="pub-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
          >
            {[
              "preparing",
              "ready_for_upload",
              "uploaded",
              "in_review",
              "live",
              "update_needed",
            ].map((value) => (
              <option key={value} value={value}>
                {value.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await updateProfileAction({
            projectId,
            plannedPublishDate: planned || null,
            actualPublishDate: actual || null,
            liveListingUrl: url.trim() || null,
            publishingStatus: status as never,
          });
          setBusy(false);
          if (!result.ok) setError(result.error);
          else router.refresh();
        }}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Save
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
