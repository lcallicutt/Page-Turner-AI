"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileDown, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { startExportAction } from "@/lib/actions/exports";

type FileType = "docx" | "pdf";
type Mode = "draft" | "final";

/**
 * Start an export.
 *
 * Two decisions, both explicit and neither defaulted:
 *
 * - **Format.** DOCX stays editable, which is what a proofreader or a
 *   retailer's own converter wants. PDF is fixed, which is what a print
 *   interior needs.
 * - **Draft or final.** A final export is checked strictly and refuses to
 *   produce a file with unresolved placeholders in it; a draft warns and
 *   proceeds. Nothing picks this for the author, because "I meant to send
 *   that to my editor, not upload it" is not a recoverable mistake.
 */
export function StartExportForm({
  projectId,
  blockingFindings,
}: {
  projectId: string;
  blockingFindings: number;
}) {
  const router = useRouter();
  const [type, setType] = React.useState<FileType | null>(null);
  const [mode, setMode] = React.useState<Mode | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [blocked, setBlocked] = React.useState<{ message: string; severity: string }[] | null>(
    null,
  );

  const start = async () => {
    if (!type || !mode) return;
    setBusy(true);
    setError(null);
    setBlocked(null);
    const result = await startExportAction({ projectId, type, mode, formatProfileId: null });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.data.blockedBy) {
      setBlocked(result.data.blockedBy);
      return;
    }
    router.push(`/dashboard/projects/${projectId}/exports/${result.data.exportId}`);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">File format</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Option
            selected={type === "docx"}
            onSelect={() => setType("docx")}
            title="Word document (.docx)"
            detail="Editable. What most editors, proofreaders, and retailer converters expect."
          />
          <Option
            selected={type === "pdf"}
            onSelect={() => setType("pdf")}
            title="PDF"
            detail="Fixed pages. What a print interior needs, and what looks the same everywhere."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What is this for?</CardTitle>
          <CardDescription>This changes how strictly the file is checked.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Option
            selected={mode === "draft"}
            onSelect={() => setMode("draft")}
            title="A draft"
            detail="For reading, reviewing, or sending to someone. Problems are reported, not blocked."
          />
          <Option
            selected={mode === "final"}
            onSelect={() => setMode("final")}
            title="The final file"
            detail="For publishing. Unresolved placeholders and structural problems stop the export."
          />
        </CardContent>
      </Card>

      {mode === "final" && blockingFindings > 0 ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          You have {blockingFindings} blocking issue{blockingFindings === 1 ? "" : "s"} open. A
          final export will refuse to run until they are dealt with.
        </p>
      ) : null}

      <Button onClick={start} disabled={busy || !type || !mode}>
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <FileDown className="mr-2 h-4 w-4" />
        )}
        {busy ? "Generating…" : "Generate the file"}
      </Button>

      {busy ? (
        <p aria-live="polite" className="text-muted-foreground text-sm">
          Assembling your book and rendering it. A long manuscript takes a moment.
        </p>
      ) : null}

      {blocked ? (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4" aria-hidden />
              Not exported
            </CardTitle>
            <CardDescription>
              These checks did not pass, so no file was produced. Fix them, or export a draft
              instead.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {blocked.map((check, index) => (
                <li key={index}>• {check.message}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Option({
  selected,
  onSelect,
  title,
  detail,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`rounded-lg border p-4 text-left transition-colors ${
        selected ? "border-primary bg-primary/5" : "hover:bg-muted/50"
      }`}
    >
      <span className="block font-medium">{title}</span>
      <span className="text-muted-foreground mt-1 block text-sm">{detail}</span>
    </button>
  );
}
