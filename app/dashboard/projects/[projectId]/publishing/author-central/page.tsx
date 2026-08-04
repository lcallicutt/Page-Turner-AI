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
import { authorCentralTasks } from "@/db/schema";
import { TaskList } from "@/components/publishing/task-list";

export const metadata: Metadata = { title: "Author Central" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadPublishingPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/publishing`);
  const tasks = await getDb()
    .select()
    .from(authorCentralTasks)
    .where(
      and(eq(authorCentralTasks.projectId, projectId), eq(authorCentralTasks.userId, userId)),
    )
    .orderBy(asc(authorCentralTasks.sortOrder));
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Author Central</h1>
      <PublishingNav projectId={projectId} current="/author-central" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your author profile, step by step</CardTitle>
          <CardDescription>
            Done by you, inside Author Central. Nothing here logs in for you or uploads on your
            behalf, and editorial reviews belong there only when real people wrote them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TaskList
            kind="author-central"
            items={tasks.map((task) => ({
              id: task.id,
              title: task.title,
              status: task.status,
              evidenceUrl: task.externalUrl,
              evidenceNote: task.notes,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
