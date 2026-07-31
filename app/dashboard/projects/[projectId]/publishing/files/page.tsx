import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PublishingNav } from "@/components/publishing/nav";
import { loadPublishingPage } from "@/lib/publishing/page-guard";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listExports, isExportStale } from "@/lib/exports/export-service";
import { SelectExportButton, VerifyChecklist } from "@/components/publishing/misc-forms";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";

export const metadata: Metadata = { title: "File Readiness" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const jobs = (await listExports(projectId, userId, 10)).filter(
    (job) => job.status === "completed" && !job.fileDeleted,
  );
  const selected = jobs.find((job) => job.id === profile.selectedExportId);
  const stale = selected ? await isExportStale(selected, projectId, userId) : false;
  const fileReference = await findRequirement("files.ebook-manuscript");
  const coverReference = await findRequirement("cover.ebook");

  const MANUSCRIPT_CHECKS = [
    "Correct title and subtitle",
    "Correct author name",
    "Front matter present, including the copyright page",
    "Table of contents works",
    "Chapters in order, page breaks reviewed",
    "Back matter present, including the author bio",
    "No unresolved placeholders and no blocking findings",
    "The file opens and includes the latest manuscript changes",
    "Export validation passed",
  ];
  const COVER_CHECKS = [
    "Correct title, subtitle, and author",
    "Readable at thumbnail size",
    "Correct dimensions and format for the edition",
    "Ebook or print cover selected to match the format",
    "Spine and back cover included where print requires them",
    "Bleed reviewed and barcode area considered for print",
    "Rights to all images and fonts confirmed",
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">File readiness</h1>
      <PublishingNav projectId={projectId} current="/files" />
      {fileReference ? <RequirementNote reference={fileReference} /> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Choose the export you will upload</CardTitle>
          <CardDescription>
            The same file is not always right for ebook and print — pick deliberately, and
            regenerate if the manuscript moved on.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {jobs.length === 0 ? (
            <p className="text-sm">
              No downloadable exports.{" "}
              <Link href={`/dashboard/projects/${projectId}/exports/new`} className="underline">
                Generate one
              </Link>
              .
            </p>
          ) : (
            <ul className="space-y-2">
              {jobs.map((job) => (
                <li
                  key={job.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm"
                >
                  <span className="min-w-0 flex-1 font-medium">{job.fileName}</span>
                  <Badge variant="outline">{job.exportType.toUpperCase()}</Badge>
                  <Badge variant={job.exportMode === "final" ? "default" : "secondary"}>
                    {job.exportMode}
                  </Badge>
                  <span className="text-muted-foreground">
                    {job.createdAt.toLocaleDateString()}
                  </span>
                  <SelectExportButton
                    projectId={projectId}
                    exportId={job.id}
                    selected={job.id === profile.selectedExportId}
                  />
                </li>
              ))}
            </ul>
          )}
          {selected && selected.exportMode !== "final" ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
              The selected export is a draft. Generate a final export before uploading.
            </p>
          ) : null}
          {stale ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
              The manuscript has changed since this export was generated.{" "}
              <Link href={`/dashboard/projects/${projectId}/exports/new`} className="underline">
                Regenerate
              </Link>{" "}
              before uploading.
            </p>
          ) : null}
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/projects/${projectId}/exports`}>Export history</Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Manuscript checklist</CardTitle>
        </CardHeader>
        <CardContent>
          <VerifyChecklist
            projectId={projectId}
            target="manuscript"
            items={MANUSCRIPT_CHECKS}
            verifiedAt={profile.manuscriptVerifiedAt?.toISOString() ?? null}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cover checklist</CardTitle>
          <CardDescription>
            Dimensions are the retailer&apos;s current requirement — check the source below, and
            the cover brief for working figures.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <VerifyChecklist
            projectId={projectId}
            target="cover"
            items={COVER_CHECKS}
            verifiedAt={profile.coverVerifiedAt?.toISOString() ?? null}
          />
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/resources/cover-brief?project=${projectId}`}>
              Open the cover brief
            </Link>
          </Button>
        </CardContent>
      </Card>
      {coverReference ? <RequirementNote reference={coverReference} /> : null}
    </div>
  );
}
