"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  approveEmailMessageAction,
  saveEmailMessageAction,
  setEmailMessageStatusAction,
} from "@/lib/actions/launch";
import { Field, selectClass } from "./field";

export interface EmailMessageView {
  id: string;
  messageKey: string;
  sequenceNumber: number;
  purpose: string | null;
  subjectLine: string | null;
  previewText: string | null;
  bodyPlainText: string;
  bodyHtml: string;
  callToActionText: string | null;
  callToActionUrl: string | null;
  scheduledFor: string | null;
  status: string;
  versionNumber: number;
  createdBy: string;
}

interface SubjectOption {
  style: string;
  subject_line: string;
  preview_text?: string;
  flags?: { code: string; message: string }[];
}

const paragraphsToHtml = (body: string) =>
  body
    .split(/\n{2,}/)
    .map((part) => `<p>${part.trim()}</p>`)
    .join("");

/**
 * One email in the sequence. Saving creates a new version (the old one
 * is preserved); approving is an explicit act on a version the author
 * has read. AI drafts arrive as drafts and never approve themselves.
 */
export function EmailMessageEditor({
  projectId,
  campaignId,
  message,
}: {
  projectId: string;
  campaignId: string;
  message: EmailMessageView;
}) {
  const router = useRouter();
  const [subject, setSubject] = React.useState(message.subjectLine ?? "");
  const [preview, setPreview] = React.useState(message.previewText ?? "");
  const [body, setBody] = React.useState(message.bodyPlainText);
  const [ctaText, setCtaText] = React.useState(message.callToActionText ?? "");
  const [ctaUrl, setCtaUrl] = React.useState(message.callToActionUrl ?? "");
  const [scheduledFor, setScheduledFor] = React.useState(message.scheduledFor ?? "");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [subjectOptions, setSubjectOptions] = React.useState<SubjectOption[]>([]);

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    const result = await fn();
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? "That did not work.");
      return;
    }
    router.refresh();
  };

  const save = () =>
    run("save", () =>
      saveEmailMessageAction({
        campaignId,
        messageKey: message.messageKey,
        sequenceNumber: message.sequenceNumber,
        purpose: message.purpose,
        subjectLine: subject || null,
        previewText: preview || null,
        bodyHtml: paragraphsToHtml(body),
        callToActionText: ctaText || null,
        callToActionUrl: ctaUrl,
        scheduledFor: scheduledFor || null,
      }),
    );

  const generate = async (tool: "email-message" | "email-revision" | "subject-lines") => {
    setBusy(tool);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = { tool };
      if (tool === "email-message") {
        payload.campaignId = campaignId;
        payload.messageKey = message.messageKey;
        payload.purpose = message.purpose ?? `Launch email ${message.sequenceNumber}`;
      } else if (tool === "email-revision") {
        payload.messageId = message.id;
      } else {
        payload.purpose = message.purpose ?? `Launch email ${message.sequenceNumber}`;
      }
      const response = await fetch(`/api/projects/${projectId}/ai/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!result.ok) {
        setError(result.error ?? "That did not work.");
        return;
      }
      if (tool === "subject-lines") {
        setSubjectOptions(result.data?.output?.options ?? []);
        setNotice("Subject-line options generated — pick one or keep your own.");
      } else {
        setNotice("AI draft saved as a new draft version. Review it before approving.");
      }
      router.refresh();
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(`Copied ${label}.`);
    } catch {
      setError("Your browser would not let us copy. Select the text manually.");
    }
  };

  const canApprove = message.status === "draft" || message.status === "reviewed";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">
          Email {message.sequenceNumber}
          {message.purpose ? ` · ${message.purpose}` : ""}
        </span>
        <Badge variant="outline">v{message.versionNumber}</Badge>
        <Badge variant={message.status === "approved" ? "default" : "secondary"}>
          {message.status.replace(/_/g, " ")}
        </Badge>
        {message.createdBy === "ai" && message.status === "draft" ? (
          <Badge variant="destructive">AI draft — review required</Badge>
        ) : message.createdBy === "ai" ? (
          <Badge variant="outline">AI drafted</Badge>
        ) : message.createdBy === "template" ? (
          <Badge variant="outline">Template starter</Badge>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Subject line">
          <Input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Preview text">
          <Input value={preview} maxLength={200} onChange={(e) => setPreview(e.target.value)} />
        </Field>
        <Field label="Call-to-action text">
          <Input value={ctaText} maxLength={200} onChange={(e) => setCtaText(e.target.value)} />
        </Field>
        <Field label="Call-to-action URL">
          <Input
            type="url"
            value={ctaUrl}
            maxLength={500}
            placeholder="https://…"
            onChange={(e) => setCtaUrl(e.target.value)}
          />
        </Field>
        <Field label="Planned send date (your own tool sends it)">
          <Input
            type="date"
            value={scheduledFor}
            onChange={(e) => setScheduledFor(e.target.value)}
          />
        </Field>
      </div>

      <Field label="Body (plain paragraphs, separated by blank lines)">
        <Textarea
          rows={10}
          maxLength={20000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      <p className="text-muted-foreground text-xs">
        Write plain paragraphs — they are stored as simple HTML, and anything pasted in is
        sanitized through the shared allow-list on save.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy !== null} onClick={save}>
          {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save as new version
        </Button>
        {canApprove ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() =>
              run("approve", () => approveEmailMessageAction({ messageId: message.id }))
            }
          >
            {busy === "approve" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Check className="mr-2 h-4 w-4" />
            )}
            Approve
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          onClick={() => copy("plain text", message.bodyPlainText)}
        >
          <Copy className="mr-2 h-4 w-4" />
          Copy plain text
        </Button>
        <Button size="sm" variant="outline" onClick={() => copy("safe HTML", message.bodyHtml)}>
          <Copy className="mr-2 h-4 w-4" />
          Copy safe HTML
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Handled externally:</span>
          <select
            aria-label={`External status for email ${message.sequenceNumber}`}
            className={`${selectClass} h-8 w-auto`}
            value={
              ["scheduled_externally", "sent_externally"].includes(message.status)
                ? message.status
                : ""
            }
            disabled={busy !== null}
            onChange={(e) => {
              if (!e.target.value) return;
              void run("status", () =>
                setEmailMessageStatusAction({
                  messageId: message.id,
                  status: e.target.value,
                }),
              );
            }}
          >
            <option value="">—</option>
            <option value="scheduled_externally">Scheduled in my email tool</option>
            <option value="sent_externally">Sent from my email tool</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => generate("email-message")}
        >
          {busy === "email-message" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          Generate draft with AI
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => generate("email-revision")}
        >
          {busy === "email-revision" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          Revise with AI
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => generate("subject-lines")}
        >
          {busy === "subject-lines" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          Subject lines
        </Button>
      </div>

      {subjectOptions.length > 0 ? (
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm font-medium">Subject-line options (drafts to review)</p>
          <ul className="space-y-2 text-sm">
            {subjectOptions.map((option, index) => (
              <li key={index} className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{option.style.replace(/_/g, " ")}</Badge>
                  <span>{option.subject_line}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSubject(option.subject_line);
                      if (option.preview_text) setPreview(option.preview_text);
                    }}
                  >
                    Use
                  </Button>
                </div>
                {option.flags && option.flags.length > 0 ? (
                  <ul className="text-muted-foreground list-disc pl-5 text-xs">
                    {option.flags.map((flag) => (
                      <li key={flag.code}>{flag.message}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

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
