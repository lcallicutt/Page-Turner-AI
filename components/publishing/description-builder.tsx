"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { approveDescriptionAction, saveDescriptionAction } from "@/lib/actions/publishing";

export interface DescriptionVersionView {
  id: string;
  versionNumber: number;
  status: string;
  createdBy: string;
  characterCount: number;
  wordCount: number;
  plainTextContent: string;
  isCurrent: boolean;
  createdAt: string;
}

/**
 * The description workspace. Versions are append-only; approving is an
 * explicit act on a version the author has read — AI drafts arrive as
 * drafts and nothing approves itself. Validation problems are shown as
 * guidance and never claim to guarantee retailer acceptance.
 */
export function DescriptionBuilder({
  projectId,
  versions,
  problems,
}: {
  projectId: string;
  versions: DescriptionVersionView[];
  problems: string[];
}) {
  const router = useRouter();
  const current = versions.find((version) => version.isCurrent);
  const [content, setContent] = React.useState(current?.plainTextContent ?? "");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [instruction, setInstruction] = React.useState("");

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, key: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    const result = await fn();
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? "That did not work.");
      return false;
    }
    router.refresh();
    return true;
  };

  const generate = async (tool: "description" | "description-revision") => {
    setBusy(tool);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/ai/publishing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool,
          ...(tool === "description-revision"
            ? { descriptionId: current?.id, revisionInstruction: instruction }
            : {}),
        }),
      });
      const payload = await response.json();
      if (!payload.ok) {
        setError(payload.error ?? "That did not work.");
        return;
      }
      const warnings: string[] = payload.data?.output?.unsupported_claim_warnings ?? [];
      setNotice(
        `Draft v${payload.data.versionNumber} created — review it before approving.` +
          (warnings.length ? ` Notes from the draft: ${warnings.join(" ")}` : ""),
      );
      router.refresh();
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const copyPlain = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setNotice("Copied as plain text.");
    } catch {
      setError("Your browser would not let us copy. Select the text manually.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="description-editor">Your description</Label>
        <Textarea
          id="description-editor"
          rows={12}
          maxLength={6000}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Write it yourself, or generate a first draft and edit it here."
        />
        <p className="text-muted-foreground text-xs" aria-live="polite">
          {content.length} characters · {content.split(/\s+/).filter(Boolean).length} words
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy !== null || content.trim().length === 0}
          onClick={() =>
            run(
              () =>
                saveDescriptionAction({
                  projectId,
                  descriptionType: "ebook",
                  content,
                }),
              "save",
            )
          }
        >
          {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save as a new version
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => generate("description")}
        >
          {busy === "description" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          Generate a first draft
        </Button>
        <Button size="sm" variant="outline" onClick={copyPlain}>
          <Copy className="mr-2 h-4 w-4" />
          Copy plain text
        </Button>
      </div>

      {current ? (
        <div className="space-y-2">
          <Label htmlFor="revise-instruction">Ask for a revision of the current version</Label>
          <div className="flex flex-wrap gap-2">
            <Textarea
              id="revise-instruction"
              rows={1}
              maxLength={600}
              className="min-w-60 flex-1"
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="Make it warmer / more concise / strengthen the hook…"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null || instruction.trim().length === 0}
              onClick={() => generate("description-revision")}
            >
              {busy === "description-revision" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" />
              )}
              Revise
            </Button>
          </div>
        </div>
      ) : null}

      {problems.length > 0 ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          <p className="font-medium">Worth fixing before you approve</p>
          <ul className="mt-1 list-disc pl-5">
            {problems.map((problem, index) => (
              <li key={index}>{problem}</li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-1 text-xs">
            Guidance only — passing these checks does not guarantee retailer acceptance.
          </p>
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

      <div className="space-y-2">
        <h3 className="text-sm font-medium">Versions</h3>
        <ul className="space-y-2">
          {versions.map((version) => (
            <li key={version.id} className="rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">v{version.versionNumber}</span>
                <Badge variant="outline">
                  {version.createdBy === "ai" ? "AI draft" : "You"}
                </Badge>
                <Badge variant={version.status === "approved" ? "default" : "secondary"}>
                  {version.status}
                </Badge>
                <span className="text-muted-foreground">
                  {version.wordCount} words · {new Date(version.createdAt).toLocaleDateString()}
                </span>
                <span className="ml-auto flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setContent(version.plainTextContent)}
                  >
                    Load into editor
                  </Button>
                  {version.status !== "approved" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() =>
                        run(
                          () => approveDescriptionAction({ descriptionId: version.id }),
                          version.id,
                        )
                      }
                    >
                      {busy === version.id ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="mr-2 h-4 w-4" />
                      )}
                      Approve
                    </Button>
                  ) : null}
                </span>
              </div>
              <p className="text-muted-foreground mt-2 line-clamp-2">
                {version.plainTextContent}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
