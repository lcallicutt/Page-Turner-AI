"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useAutosave } from "@/hooks/use-autosave";
import { saveChapterAction } from "@/lib/actions/manuscript";
import { EDIT_ACTIONS, type EditAction } from "@/lib/validations/manuscript";
import { formatWordCount } from "@/lib/manuscript/stats";
import { RichTextEditor, type RichTextEditorHandle } from "./rich-text-editor";
import { SaveIndicator } from "./save-indicator";

/**
 * The chapter editing workspace.
 *
 * The two pieces of state that matter:
 *
 * - `versionRef` tracks the version the editor is writing on top of. Every
 *   save sends it, and every successful save — or landed generation —
 *   advances it. Without this, the first save after a generation would be
 *   rejected as stale forever.
 * - `proposal` holds an AI suggestion that has *not* been applied. Nothing
 *   an AI produced reaches the manuscript until the author presses Apply,
 *   which routes through the ordinary save path with its version check.
 */

const EDIT_LABELS: Record<EditAction, string> = {
  rewrite: "Rewrite",
  expand: "Expand",
  shorten: "Shorten",
  simplify: "Simplify",
  strengthen: "Strengthen",
  tone: "Match my tone",
  clarity: "Improve clarity",
  grammar: "Fix grammar",
};

type Proposal =
  | {
      kind: "selection";
      action: EditAction;
      original: string;
      revised: string;
      explanation: string;
    }
  | { kind: "part"; part: string; html: string };

interface ChapterWorkspaceProps {
  chapterId: string;
  projectId: string;
  chapterNumber: number;
  initialTitle: string;
  initialContent: string;
  initialWordCount: number;
  initialVersion: number;
  targetWordCount: number | null;
  isApproved: boolean;
}

export function ChapterWorkspace({
  chapterId,
  projectId,
  chapterNumber,
  initialTitle,
  initialContent,
  initialWordCount,
  initialVersion,
  targetWordCount,
  isApproved,
}: ChapterWorkspaceProps) {
  const router = useRouter();
  const editorRef = React.useRef<RichTextEditorHandle>(null);

  const [title, setTitle] = React.useState(initialTitle);
  const [content, setContent] = React.useState(initialContent);
  const [wordCount, setWordCount] = React.useState(initialWordCount);
  const [selection, setSelection] = React.useState("");
  const [proposal, setProposal] = React.useState<Proposal | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [gaps, setGaps] = React.useState<string[]>([]);
  const [instructions, setInstructions] = React.useState("");
  const [isStale, setIsStale] = React.useState(false);

  /** The version this editor believes it is writing on top of. */
  const versionRef = React.useRef(initialVersion);

  const values = React.useMemo(() => ({ title, content }), [title, content]);

  const { status, saveNow } = useAutosave({
    values,
    // Autosave stops once the chapter is approved or the editor is known
    // to be behind — in both cases the server would refuse the write, and
    // retrying on a timer would only produce a stream of failures.
    enabled: !isApproved && !isStale && title.trim().length > 0,
    debounceMs: 2000,
    onSave: async (current) => {
      const result = await saveChapterAction({
        chapterId,
        expectedVersion: versionRef.current,
        title: current.title,
        content: current.content,
      });
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      if (result.data.stale) {
        // Reported as a failure on purpose: the content is *not* saved, and
        // telling the hook otherwise would leave the author looking at a
        // "Saved" badge over text that never landed.
        setIsStale(true);
        setError("This chapter was changed somewhere else. Reload to see the latest version.");
        router.refresh();
        return false;
      }
      versionRef.current = result.data.version;
      setWordCount(result.data.wordCount);
      setError(null);
      return true;
    },
  });

  /** Post to a generation endpoint and surface a safe error if it fails. */
  const callApi = React.useCallback(
    async (url: string, body: unknown, label: string): Promise<unknown | null> => {
      setBusy(label);
      setError(null);
      try {
        // Flush pending edits first, so a generation never lands on top of
        // a version the server has not seen yet.
        await saveNow();
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const payload = (await response.json()) as
          { ok: true; data: unknown } | { ok: false; error: string };
        if (!payload.ok) {
          setError(payload.error);
          return null;
        }
        return payload.data;
      } catch {
        setError("Something went wrong. Please try again.");
        return null;
      } finally {
        setBusy(null);
      }
    },
    [saveNow],
  );

  const generateDraft = React.useCallback(async () => {
    const data = await callApi(
      `/api/chapters/${chapterId}/draft`,
      { instructions: instructions.trim() || undefined, expectedVersion: versionRef.current },
      "draft",
    );
    if (!data) return;
    const result = data as { version: number; wordCount: number; gapsToFill: string[] };
    versionRef.current = result.version;
    setWordCount(result.wordCount);
    setGaps(result.gapsToFill ?? []);
    // The body was replaced server-side; reload to show it rather than
    // guessing at what was stored.
    router.refresh();
  }, [callApi, chapterId, instructions, router]);

  const generatePart = React.useCallback(
    async (part: "introduction" | "conclusion" | "transition") => {
      const data = await callApi(
        `/api/chapters/${chapterId}/part`,
        { part, instructions: instructions.trim() || undefined },
        part,
      );
      if (!data) return;
      const result = data as { proposal: string };
      setProposal({ kind: "part", part, html: result.proposal });
    },
    [callApi, chapterId, instructions],
  );

  const runEditAction = React.useCallback(
    async (action: EditAction) => {
      const selected = editorRef.current?.getSelectionText() ?? "";
      if (!selected.trim()) {
        setError("Select some text in the chapter first.");
        return;
      }
      const data = await callApi(
        `/api/chapters/${chapterId}/edit`,
        { action, selection: selected, instructions: instructions.trim() || undefined },
        action,
      );
      if (!data) return;
      const result = data as { revised: string; explanation: string };
      setProposal({
        kind: "selection",
        action,
        original: selected,
        revised: result.revised,
        explanation: result.explanation,
      });
    },
    [callApi, chapterId, instructions],
  );

  /** Apply an accepted proposal. This is the only way AI text lands. */
  const acceptProposal = React.useCallback(() => {
    if (!proposal || !editorRef.current) return;
    if (proposal.kind === "selection") {
      editorRef.current.replaceSelection(proposal.revised);
    } else {
      // A generated part is appended; the author moves it if they want it
      // elsewhere. Silently deciding where an introduction belongs inside
      // existing prose would be a guess with the author's book at stake.
      editorRef.current.setHTML(
        proposal.part === "introduction"
          ? `${proposal.html}${editorRef.current.getHTML()}`
          : `${editorRef.current.getHTML()}${proposal.html}`,
      );
    }
    setProposal(null);
  }, [proposal]);

  const percentOfTarget =
    targetWordCount && targetWordCount > 0
      ? Math.min(Math.round((wordCount / targetWordCount) * 100), 100)
      : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Badge variant="secondary">Chapter {chapterNumber}</Badge>
          <span className="text-muted-foreground text-sm">
            {formatWordCount(wordCount)} words
            {percentOfTarget !== null ? ` · ${percentOfTarget}% of target` : ""}
          </span>
        </div>
        <SaveIndicator status={status} readOnly={isApproved} />
      </div>

      {isApproved ? (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          This chapter is approved and read-only. Reopen it from the review page to make
          changes.
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm"
        >
          {error}
        </p>
      ) : null}

      {gaps.length > 0 ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900 dark:bg-amber-950">
          <p className="font-medium text-amber-900 dark:text-amber-100">
            Your material is needed here
          </p>
          <p className="mt-1 text-amber-800 dark:text-amber-200">
            These were left as placeholders rather than invented:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-amber-800 dark:text-amber-200">
            {gaps.map((gap, index) => (
              <li key={index}>{gap}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <Input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        disabled={isApproved}
        aria-label="Chapter title"
        className="text-lg font-semibold"
        maxLength={200}
      />

      <RichTextEditor
        ref={editorRef}
        initialHTML={initialContent}
        onChange={setContent}
        onSelectionChange={setSelection}
        disabled={isApproved}
        ariaLabel={`Chapter ${chapterNumber} text`}
        placeholder="Write here, or use Draft this chapter to get a first pass."
      />

      {proposal ? (
        <ProposalPanel
          proposal={proposal}
          onAccept={acceptProposal}
          onDiscard={() => setProposal(null)}
        />
      ) : null}

      {!isApproved ? (
        <div className="bg-muted/30 space-y-3 rounded-lg border p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="text-muted-foreground h-4 w-4" />
            <h2 className="text-sm font-medium">Writing help</h2>
          </div>

          <Textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            placeholder="Optional: anything specific you want from this request."
            rows={2}
            maxLength={1000}
            aria-label="Instructions for the AI"
          />

          <div className="flex flex-wrap gap-2">
            <Button onClick={generateDraft} disabled={busy !== null} size="sm">
              {busy === "draft" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Draft this chapter
            </Button>
            {(["introduction", "conclusion", "transition"] as const).map((part) => (
              <Button
                key={part}
                onClick={() => generatePart(part)}
                disabled={busy !== null}
                size="sm"
                variant="outline"
              >
                {busy === part ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {part === "transition" ? "Bridge to next chapter" : `Write the ${part}`}
              </Button>
            ))}
          </div>

          <div className="border-t pt-3">
            <p className="text-muted-foreground mb-2 text-xs">
              {selection.trim()
                ? `Editing ${selection.trim().split(/\s+/).length} selected words — you'll see the change before it's applied.`
                : "Select text in the chapter to use these."}
            </p>
            <div className="flex flex-wrap gap-2">
              {EDIT_ACTIONS.map((action) => (
                <Button
                  key={action}
                  onClick={() => runEditAction(action)}
                  disabled={busy !== null || !selection.trim()}
                  size="sm"
                  variant="secondary"
                >
                  {busy === action ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {EDIT_LABELS[action]}
                </Button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <input type="hidden" data-project-id={projectId} />
    </div>
  );
}

/**
 * An AI suggestion, shown beside what it would replace.
 *
 * Acceptance is always a deliberate act. The author sees the original and
 * the proposal together, and nothing changes until they choose.
 */
function ProposalPanel({
  proposal,
  onAccept,
  onDiscard,
}: {
  proposal: Proposal;
  onAccept: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="border-primary/40 bg-primary/5 space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">
          {proposal.kind === "selection"
            ? `Suggested ${EDIT_LABELS[proposal.action].toLowerCase()}`
            : `Suggested ${proposal.part}`}
        </h2>
        <span className="text-muted-foreground text-xs">
          Nothing is changed until you apply it
        </span>
      </div>

      {proposal.kind === "selection" ? (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-medium uppercase">
                Your text
              </p>
              <p className="bg-background rounded border p-3 text-sm whitespace-pre-wrap">
                {proposal.original}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-medium uppercase">
                Suggested
              </p>
              <div
                className="prose-chapter bg-background rounded border p-3 text-sm"
                // The server sanitized this into the seven-tag subset before
                // it was returned; it is our own output, not the model's raw text.
                dangerouslySetInnerHTML={{ __html: proposal.revised }}
              />
            </div>
          </div>
          <p className="text-muted-foreground text-sm">{proposal.explanation}</p>
        </>
      ) : (
        <div
          className="prose-chapter bg-background rounded border p-3 text-sm"
          dangerouslySetInnerHTML={{ __html: proposal.html }}
        />
      )}

      <div className="flex gap-2">
        <Button size="sm" onClick={onAccept}>
          <Check className="mr-2 h-4 w-4" />
          Apply
        </Button>
        <Button size="sm" variant="ghost" onClick={onDiscard}>
          <X className="mr-2 h-4 w-4" />
          Discard
        </Button>
      </div>
    </div>
  );
}
