"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveLaunchContactAction } from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

const CONSENT_OPTIONS: [string, string][] = [
  ["existing_relationship", "We have an existing relationship"],
  ["opted_in", "They opted in to hear from me"],
  ["requested", "They asked about the book"],
  ["none_recorded", "No basis recorded yet"],
];

const OUTREACH_STATUSES: [string, string][] = [
  ["not_contacted", "Not contacted"],
  ["draft_ready", "Draft ready"],
  ["contacted", "Contacted"],
  ["interested", "Interested"],
  ["confirmed", "Confirmed"],
  ["declined", "Declined"],
  ["no_response", "No response"],
  ["completed", "Completed"],
  ["archived", "Archived"],
];

const CONTACT_TYPES: [string, string][] = [
  ["launch_team", "Launch team"],
  ["partner", "Partner"],
  ["influencer", "Influencer"],
  ["podcast_host", "Podcast host"],
  ["reviewer", "Reviewer"],
  ["friend", "Friend or colleague"],
  ["media", "Media"],
  ["custom", "Other"],
];

export interface ContactView {
  id: string;
  name: string;
  organization: string | null;
  contactType: string;
  relationship: string | null;
  outreachStatus: string;
  consentStatus: string;
  followUpAt: string | null;
}

/** Inline controls for one contact: consent, outreach status, follow-up date. */
export function ContactEditor({
  projectId,
  contact,
}: {
  projectId: string;
  contact: ContactView;
}) {
  const router = useRouter();
  const [consent, setConsent] = React.useState(contact.consentStatus);
  const [status, setStatus] = React.useState(contact.outreachStatus);
  const [followUp, setFollowUp] = React.useState(contact.followUpAt ?? "");
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    const result = await saveLaunchContactAction({
      projectId,
      contactId: contact.id,
      name: contact.name,
      organization: contact.organization,
      contactType: contact.contactType,
      relationship: contact.relationship,
      consentStatus: consent,
      outreachStatus: status,
      followUpAt: followUp || null,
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
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Basis for contacting">
          <select
            className={selectClass}
            value={consent}
            onChange={(e) => setConsent(e.target.value)}
          >
            {CONSENT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Outreach status">
          <select
            className={selectClass}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {OUTREACH_STATUSES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Follow-up date">
          <Input type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={save} disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save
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

/** Add one person the author personally knows or chose to approach. */
export function ContactForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [organization, setOrganization] = React.useState("");
  const [contactType, setContactType] = React.useState("launch_team");
  const [email, setEmail] = React.useState("");
  const [relationship, setRelationship] = React.useState("");
  const [consent, setConsent] = React.useState("none_recorded");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    setError(null);
    const result = await saveLaunchContactAction({
      projectId,
      name,
      organization: organization || null,
      contactType,
      email: email || "",
      relationship: relationship || null,
      consentStatus: consent,
      notes: notes || null,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setName("");
    setOrganization("");
    setEmail("");
    setRelationship("");
    setNotes("");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-xs">
        Personal outreach only: people you genuinely know or who asked to hear from you. This is
        not a mailing list — nothing is sent by the product, and bulk messaging strangers is not
        what this is for.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Organization (optional)">
          <Input
            value={organization}
            maxLength={200}
            onChange={(e) => setOrganization(e.target.value)}
          />
        </Field>
        <Field label="Contact type">
          <select
            className={selectClass}
            value={contactType}
            onChange={(e) => setContactType(e.target.value)}
          >
            {CONTACT_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Email (optional, never contacted automatically)">
          <Input
            type="email"
            value={email}
            maxLength={254}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="How you know them">
          <Input
            value={relationship}
            maxLength={600}
            onChange={(e) => setRelationship(e.target.value)}
          />
        </Field>
        <Field label="Basis for contacting">
          <select
            className={selectClass}
            value={consent}
            onChange={(e) => setConsent(e.target.value)}
          >
            {CONSENT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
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
      <Button size="sm" onClick={add} disabled={busy || name.trim() === ""}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Add contact
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
