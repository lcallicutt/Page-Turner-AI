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
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { bookDescriptions } from "@/db/schema";
import { DescriptionBuilder } from "@/components/publishing/description-builder";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";
import { validateDescription } from "@/lib/publishing/description-validation";

export const metadata: Metadata = { title: "Book Description" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const versions = await getDb()
    .select()
    .from(bookDescriptions)
    .where(and(eq(bookDescriptions.projectId, projectId), eq(bookDescriptions.userId, userId)))
    .orderBy(desc(bookDescriptions.createdAt))
    .limit(20);
  const current = versions.find((version) => version.isCurrent === 1);
  const problems = current ? validateDescription(current.plainTextContent) : [];
  const reference = await findRequirement("description.guidelines");
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Book description</h1>
      <PublishingNav projectId={projectId} current="/description" />
      {reference ? <RequirementNote reference={reference} /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Write, generate, and approve</CardTitle>
          <CardDescription>
            Every AI draft arrives as a draft. Approving is your explicit act, on a version you
            read.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DescriptionBuilder
            projectId={projectId}
            problems={problems}
            versions={versions.map((version) => ({
              id: version.id,
              versionNumber: version.versionNumber,
              status: version.status,
              createdBy: version.createdBy,
              characterCount: version.characterCount,
              wordCount: version.wordCount,
              plainTextContent: version.plainTextContent,
              isCurrent: version.isCurrent === 1,
              createdAt: version.createdAt.toISOString(),
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
