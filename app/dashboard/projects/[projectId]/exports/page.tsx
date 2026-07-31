import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { assembleManuscript } from "@/lib/manuscript/assemble-manuscript";
import { listExports } from "@/lib/exports/export-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Exports" };

/** Bytes → something a person can read. */
function formatSize(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Export history.
 *
 * Every export records the checksum of the manuscript it came from, so
 * this page can say plainly whether a file still matches the book — which
 * matters most when an author is about to upload one, or has already sent
 * one to someone.
 */
export default async function ExportsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();

  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) notFound();

  const jobs = await listExports(projectId, userId);

  // Assembled once, and only its checksum used. Comparing each job against
  // one current checksum is a single assembly rather than one per row.
  const assembled = jobs.length > 0 ? await assembleManuscript(projectId, userId) : null;
  const currentChecksum = assembled?.document.metadata.checksum ?? null;

  const base = `/dashboard/projects/${projectId}`;

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`${base}/manuscript/review`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to review
        </Link>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Exports</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Every file you have generated, and whether it still matches your manuscript.
          </p>
        </div>
        <Button asChild>
          <Link href={`${base}/exports/new`}>
            <FileDown className="mr-2 h-4 w-4" />
            New export
          </Link>
        </Button>
      </header>

      {jobs.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No exports yet</CardTitle>
            <CardDescription>
              When your manuscript is ready, generate a Word document or a PDF.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={`${base}/exports/new`}>Create your first export</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {jobs.map((job) => {
            const stale =
              job.manuscriptChecksum !== null &&
              currentChecksum !== null &&
              job.manuscriptChecksum !== currentChecksum;
            return (
              <li key={job.id}>
                <Link
                  href={`${base}/exports/${job.id}`}
                  className="hover:bg-muted/50 block rounded-lg border p-4 transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {job.fileName ?? `${job.exportType.toUpperCase()} export`}
                    </span>
                    <Badge variant="outline">{job.exportType.toUpperCase()}</Badge>
                    <Badge variant={job.exportMode === "final" ? "default" : "secondary"}>
                      {job.exportMode}
                    </Badge>
                    <StatusBadge status={job.status} />
                    {job.fileDeleted ? <Badge variant="outline">File deleted</Badge> : null}
                    {stale && !job.fileDeleted ? (
                      <Badge variant="outline">Manuscript has changed since</Badge>
                    ) : null}
                  </div>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {job.createdAt.toLocaleString()} · {formatSize(job.fileSize)}
                    {job.formatProfileName ? ` · ${job.formatProfileName}` : ""}
                  </p>
                  {job.status === "failed" && job.errorMessageSafe ? (
                    <p className="text-destructive mt-1 text-sm">{job.errorMessageSafe}</p>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "completed") return <Badge variant="secondary">Ready</Badge>;
  if (status === "failed") return <Badge variant="destructive">Failed</Badge>;
  if (status === "deleted") return <Badge variant="outline">Removed</Badge>;
  return <Badge variant="outline">{status}</Badge>;
}
