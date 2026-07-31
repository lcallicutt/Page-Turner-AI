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
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { bookMetadata } from "@/db/schema";
import { MetadataForm } from "@/components/publishing/metadata-form";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";
import { loadPublishingPage as _lp } from "@/lib/publishing/page-guard";

export const metadata: Metadata = { title: "Book Metadata" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const [row] = await getDb()
    .select()
    .from(bookMetadata)
    .where(and(eq(bookMetadata.projectId, projectId), eq(bookMetadata.userId, userId)))
    .limit(1);
  const reference = await findRequirement("metadata.book-details");
  const aiReference = await findRequirement("metadata.ai-content-disclosure");
  const { project } = await _lp(projectId);
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Book metadata</h1>
      <PublishingNav projectId={projectId} current="/metadata" />
      {reference ? <RequirementNote reference={reference} /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Retailer-facing details</CardTitle>
          <CardDescription>
            Nothing is copied from the manuscript automatically — the title you sell under is a
            decision, and a mismatch shows a warning rather than a sync.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MetadataForm
            projectId={projectId}
            manuscriptTitle={project.selectedTitle ?? project.title}
            initial={{
              language: row?.language ?? "English",
              bookTitle: row?.bookTitle ?? project.selectedTitle ?? null,
              subtitle: row?.subtitle ?? project.selectedSubtitle ?? null,
              seriesName: row?.seriesName ?? null,
              seriesNumber: row?.seriesNumber ?? null,
              editionNumber: row?.editionNumber ?? null,
              authorName: row?.authorName ?? null,
              contributors: row?.contributors ?? [],
              publisherName: row?.publisherName ?? null,
              imprintName: row?.imprintName ?? null,
              publicationDate: row?.publicationDate
                ? row.publicationDate.toISOString().slice(0, 10)
                : null,
              primaryAudience: row?.primaryAudience ?? null,
              minimumReaderAge: row?.minimumReaderAge ?? null,
              maximumReaderAge: row?.maximumReaderAge ?? null,
              adultContentFlag: row?.adultContentFlag ?? false,
              publicDomainFlag: row?.publicDomainFlag ?? false,
              aiContentDisclosureNotes: row?.aiContentDisclosureNotes ?? null,
              metadataNotes: row?.metadataNotes ?? null,
              baseUpdatedAt: row?.updatedAt.toISOString() ?? null,
            }}
          />
        </CardContent>
      </Card>
      {aiReference ? <RequirementNote reference={aiReference} /> : null}
    </div>
  );
}
