import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { reviewRequestWorkflows } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LaunchNav } from "@/components/launch/nav";
import { ReviewWorkflowForm } from "@/components/launch/review-workflow-form";
import { loadLaunchPage } from "@/lib/launch/page-guard";

export const metadata: Metadata = { title: "Honest Reviews" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);

  const [workflow] = await getDb()
    .select()
    .from(reviewRequestWorkflows)
    .where(
      and(
        eq(reviewRequestWorkflows.projectId, projectId),
        eq(reviewRequestWorkflows.userId, userId),
      ),
    )
    .orderBy(asc(reviewRequestWorkflows.createdAt))
    .limit(1);

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Honest review workflow</h1>
      <LaunchNav projectId={projectId} current="/reviews" />

      <Card className="border-amber-300 dark:border-amber-900">
        <CardHeader>
          <CardTitle className="text-base">The one standard</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          Ask everyone for an honest review, unconditionally, with nothing offered in return.
          Risky wording is flagged for you but never blocks a save — you keep editorial control,
          with the warning visible.
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your workflow</CardTitle>
          <CardDescription>
            Who you ask, when, and with what words. Requests are sent by you, from your own
            tools.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReviewWorkflowForm
            projectId={projectId}
            initial={{
              workflowId: workflow?.id ?? null,
              workflowName: workflow?.workflowName ?? "Honest review request",
              audience: workflow?.audience ?? null,
              timing: workflow?.timing ?? null,
              requestText: workflow?.requestText ?? "",
              followUpText: workflow?.followUpText ?? null,
              thankYouText: workflow?.thankYouText ?? null,
              destinationUrl: workflow?.destinationUrl ?? null,
              status: workflow?.status ?? "draft",
              honestyAcknowledged: (workflow?.honestyAcknowledged ?? 0) === 1,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
