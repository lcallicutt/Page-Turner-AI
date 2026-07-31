import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Check, Download } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import {
  findOwnedExport,
  isExportStale,
  listExportValidations,
} from "@/lib/exports/export-service";
import { ExportActions } from "@/components/exports/export-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Export" };

function formatSize(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * One export, with the checks that were run on it.
 *
 * The validation report lists passing checks as well as failing ones. A
 * report that only shows problems cannot answer "was this actually
 * checked?" — which is the question that matters when someone is about to
 * publish the file.
 *
 * The export id in the URL is looked up with the owner's id in the WHERE
 * clause, so another author's export is indistinguishable from one that
 * does not exist.
 */
export default async function ExportDetailPage({
  params,
}: {
  params: Promise<{ projectId: string; exportId: string }>;
}) {
  await requireAuth();
  const { projectId, exportId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();

  const job = await findOwnedExport(exportId, userId);
  // Also check the export belongs to *this* project, so a valid id from
  // another of the author's books cannot be rendered under this URL.
  if (!job || job.projectId !== projectId) notFound();

  const [validations, stale] = await Promise.all([
    listExportValidations(exportId, userId),
    isExportStale(job, projectId, userId),
  ]);

  const failed = validations.filter((check) => !check.passed);
  const passed = validations.filter((check) => check.passed);
  const downloadable = job.status === "completed" && !job.fileDeleted;
  const base = `/dashboard/projects/${projectId}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <nav className="text-sm">
        <Link href={`${base}/exports`} className="text-muted-foreground hover:text-foreground">
          ← Back to exports
        </Link>
      </nav>

      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">
          {job.fileName ?? `${job.exportType.toUpperCase()} export`}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{job.exportType.toUpperCase()}</Badge>
          <Badge variant={job.exportMode === "final" ? "default" : "secondary"}>
            {job.exportMode}
          </Badge>
          <Badge variant={job.status === "completed" ? "secondary" : "outline"}>
            {job.status}
          </Badge>
          {job.fileDeleted ? <Badge variant="outline">File deleted</Badge> : null}
        </div>
        <p className="text-muted-foreground text-sm">
          {job.createdAt.toLocaleString()} · {formatSize(job.fileSize)}
          {job.formatProfileName ? ` · ${job.formatProfileName}` : ""}
        </p>
      </header>

      {job.status === "failed" ? (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="text-base">This export did not finish</CardTitle>
            <CardDescription>
              {job.errorMessageSafe ?? "Something went wrong while generating the file."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {downloadable ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your file</CardTitle>
            <CardDescription>
              Only you can download this. The link is private and is not shared with anyone.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button asChild>
              {/* A plain anchor, not a client router link: this is a file
                  response, not a page navigation. */}
              <a href={`/api/exports/${job.id}/download`}>
                <Download className="mr-2 h-4 w-4" />
                Download
              </a>
            </Button>
            {stale ? (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
                Your manuscript has changed since this file was made. It is still exactly what
                you generated — it just is not your latest text. Generate a fresh copy below if
                you need the current version.
              </p>
            ) : (
              <p className="text-muted-foreground text-sm">
                This file matches your manuscript as it stands now.
              </p>
            )}
          </CardContent>
        </Card>
      ) : job.fileDeleted ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">The file has been deleted</CardTitle>
            <CardDescription>
              The record of this export is kept so you can see it happened and what it checked.
              Your manuscript was never affected.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What was checked</CardTitle>
          <CardDescription>
            {validations.length === 0
              ? "No checks were recorded for this export."
              : `${passed.length} passed, ${failed.length} did not.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {failed.length > 0 ? (
            <ul className="space-y-2 text-sm">
              {failed.map((check) => (
                <li key={check.id} className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden
                  />
                  <span>
                    {check.message}
                    {check.locationReference ? (
                      <span className="text-muted-foreground">
                        {" "}
                        — {check.locationReference}
                      </span>
                    ) : null}
                    <span className="sr-only"> (did not pass)</span>
                  </span>
                  <Badge variant="outline" className="ml-auto shrink-0">
                    {check.severity}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : null}

          {passed.length > 0 ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                {passed.length} check{passed.length === 1 ? "" : "s"} passed
              </summary>
              <ul className="mt-2 space-y-1 text-sm">
                {passed.map((check) => (
                  <li key={check.id} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden
                    />
                    <span>
                      {check.message}
                      <span className="sr-only"> (passed)</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <p className="text-muted-foreground text-xs">
            These checks look for problems in the file PageTurner produced. Whether a retailer
            accepts it is their decision, and nothing here can promise that.
          </p>
        </CardContent>
      </Card>

      <ExportActions exportId={job.id} projectId={projectId} fileDeleted={job.fileDeleted} />
    </div>
  );
}
