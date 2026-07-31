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
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { publishingChecklistItems } from "@/db/schema";
import { TaskList } from "@/components/publishing/task-list";
import { CHECKLIST_SECTIONS } from "@/lib/publishing/checklist-definitions";
import { RequirementNote } from "@/components/publishing/requirement-note";
import { findRequirement } from "@/lib/publishing/requirements/requirement-service";

export const metadata: Metadata = { title: "KDP Checklist" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const items = await getDb()
    .select()
    .from(publishingChecklistItems)
    .where(
      and(
        eq(publishingChecklistItems.projectId, projectId),
        eq(publishingChecklistItems.userId, userId),
      ),
    )
    .orderBy(asc(publishingChecklistItems.sortOrder));
  const accountReference = await findRequirement("account.tax-interview");
  const done = items.filter((item) => item.status === "completed").length;
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Interactive KDP checklist</h1>
      <PublishingNav projectId={projectId} current="/kdp-checklist" />
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {items.length === 0
          ? "Select your publishing formats on the overview page to build your checklist."
          : `${done} of ${items.length} steps done. Tasks adapt to the formats you selected. Account steps track that you did them — tax and banking details go only into Amazon's own forms, never here.`}
      </p>
      {accountReference ? <RequirementNote reference={accountReference} /> : null}
      {CHECKLIST_SECTIONS.map((section) => {
        const sectionItems = items.filter((item) => item.section === section.key);
        if (sectionItems.length === 0) return null;
        return (
          <Card key={section.key}>
            <CardHeader>
              <CardTitle className="text-base">{section.title}</CardTitle>
              <CardDescription>
                {sectionItems.filter((item) => item.status === "completed").length} of{" "}
                {sectionItems.length} done
                {sectionItems.some(
                  (item) => item.requiredLevel === "required" && item.status === "skipped",
                )
                  ? " · a required step is skipped, which does not count as complete"
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TaskList
                kind="checklist"
                items={sectionItems.map((item) => ({
                  id: item.id,
                  title: item.title,
                  description: item.description,
                  status: item.status,
                  requiredLevel: item.requiredLevel,
                  evidenceUrl: item.evidenceUrl,
                  evidenceNote: item.evidenceNote,
                }))}
              />
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
