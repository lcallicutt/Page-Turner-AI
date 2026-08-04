"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveOutreachMessageAction } from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

export const OUTREACH_TYPES: [string, string][] = [
  ["launch_team_invite", "Launch-team invite"],
  ["partner_request", "Partner request"],
  ["podcast_pitch", "Podcast pitch"],
  ["media_pitch", "Media pitch"],
  ["review_copy_offer", "Review-copy offer"],
  ["reminder", "Reminder"],
  ["thank_you", "Thank-you"],
  ["custom", "Custom"],
];

/**
 * One outreach draft. Saving creates a new version; the author copies
 * the text into their own email or messages and sends it personally.
 * The AI draft button sends no contact identity — only the message type
 * and relationship context the author typed.
 */
export function OutreachEditor({
  projectId,
  initial,
}: {
  projectId: string;
  initial: {
    messageType: string;
    subject: string | null;
    body: string;
    versionNumber: number | null;
    createdBy: string | null;
  };
}) {
  const router = useRouter();
  const [messageType, setMessageType] = React.useState(initial.messageType);
  const [subject, setSubject] = React.useState(initial.subject ?? "");
  const [body, setBody] = React.useState(initial.body);
  const [contactType, setContactType] = React.useState("");
  const [relationshipContext, setRelationshipContext] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const save = async () => {
    setBusy("save");
    setError(null);
    setNotice(null);
    const result = await saveOutreachMessageAction({
      projectId,
      messageType,
      subject: subject || null,
      body,
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNotice(`Saved as version ${result.data.versionNumber}.`);
    router.refresh();
  };

  const draft = async () => {
    setBusy("ai");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "outreach",
          messageType,
          ...(contactType.trim() ? { contactType: contactType.trim().toLowerCase() } : {}),
          ...(relationshipContext.trim()
            ? { relationshipContext: relationshipContext.trim() }
            : {}),
        }),
      });
      const result = await response.json();
      if (!result.ok) {
        setError(result.error ?? "That did not work.");
        return;
      }
      setNotice("AI draft saved as a new draft version. Personalize it before sending.");
      router.refresh();
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {initial.versionNumber !== null ? (
          <Badge variant="outline">v{initial.versionNumber}</Badge>
        ) : null}
        {initial.createdBy === "ai" ? (
          <Badge variant="destructive">AI draft — review required</Badge>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Message type">
          <select
            className={selectClass}
            value={messageType}
            onChange={(e) => setMessageType(e.target.value)}
          >
            {OUTREACH_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Subject">
          <Input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
        </Field>
      </div>
      <Field label="Message body">
        <Textarea
          rows={8}
          maxLength={20000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy !== null || body.trim() === ""} onClick={save}>
          {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save as new version
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(subject ? `${subject}\n\n${body}` : body);
              setNotice("Copied — paste it into your own email or messages.");
            } catch {
              setError("Your browser would not let us copy. Select the text manually.");
            }
          }}
        >
          <Copy className="mr-2 h-4 w-4" />
          Copy
        </Button>
      </div>
      <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
        <Field label="Contact type for the AI draft (optional)">
          <Input
            value={contactType}
            maxLength={60}
            placeholder="e.g. podcast_host"
            onChange={(e) => setContactType(e.target.value)}
          />
        </Field>
        <Field label="Relationship context (optional)">
          <Input
            value={relationshipContext}
            maxLength={600}
            placeholder="e.g. former colleague, we met at a conference"
            onChange={(e) => setRelationshipContext(e.target.value)}
          />
        </Field>
        <div className="sm:col-span-2">
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={draft}>
            {busy === "ai" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="mr-2 h-4 w-4" />
            )}
            Draft with AI
          </Button>
          <p className="text-muted-foreground mt-1 text-xs">
            No contact&apos;s name, email, or handle is ever sent to the AI — only the message
            type and the context you typed above.
          </p>
        </div>
      </div>
      {notice ? (
        <p aria-live="polite" className="text-sm font-medium">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
