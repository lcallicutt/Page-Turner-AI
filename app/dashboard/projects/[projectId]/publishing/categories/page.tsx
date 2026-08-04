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
import { categoryResearchItems } from "@/db/schema";
import { CategoriesPanel } from "@/components/publishing/categories-panel";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";

export const metadata: Metadata = { title: "Category Research" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const items = await getDb()
    .select()
    .from(categoryResearchItems)
    .where(
      and(
        eq(categoryResearchItems.projectId, projectId),
        eq(categoryResearchItems.userId, userId),
      ),
    )
    .orderBy(desc(categoryResearchItems.createdAt));
  const reference = await findRequirement("categories.browse");
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Categories</h1>
      <PublishingNav projectId={projectId} current="/categories" />
      {reference ? <RequirementNote reference={reference} /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your research</CardTitle>
          <CardDescription>
            Category structures may change. Verify each one inside KDP before submission —
            everything here is your record, not a live catalogue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CategoriesPanel
            projectId={projectId}
            items={items.map((item) => ({
              id: item.id,
              categoryPath: item.categoryPath,
              format: item.format,
              researchStatus: item.researchStatus,
              selected: item.selected === 1,
              sourceUrl: item.sourceUrl,
              rationale: item.rationale,
              lastVerifiedAt: item.lastVerifiedAt?.toISOString() ?? null,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
