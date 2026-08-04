import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { launchTasks } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LaunchNav } from "@/components/launch/nav";
import {
  AddTaskForm,
  DeleteTaskButton,
  TaskStatusControl,
} from "@/components/launch/task-controls";
import { loadLaunchPage } from "@/lib/launch/page-guard";
import { taskIsApplicable } from "@/lib/launch/launch-service";

export const metadata: Metadata = { title: "Launch Checklist" };

const SECTIONS: [string, string][] = [
  ["strategy", "Strategy"],
  ["book-listing", "Book and listing"],
  ["assets", "Launch assets"],
  ["email", "Email campaign"],
  ["social", "Social campaign"],
  ["outreach", "Launch team and outreach"],
  ["launch-day", "Launch day"],
  ["post-launch", "Post-launch"],
];

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);

  const tasks = await getDb()
    .select()
    .from(launchTasks)
    .where(and(eq(launchTasks.launchProfileId, profile.id), eq(launchTasks.userId, userId)))
    .orderBy(asc(launchTasks.sortOrder), asc(launchTasks.createdAt));

  const applicable = tasks.filter((task) => taskIsApplicable(task, profile.selectedChannels));
  const excluded = tasks.filter((task) => !taskIsApplicable(task, profile.selectedChannels));

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch checklist</h1>
      <LaunchNav projectId={projectId} current="/checklist" />
      <p className="text-muted-foreground text-sm">
        A skipped required item never counts as complete — skipping is honest, not a shortcut.
        Tasks for channels you did not select neither block nor count.
      </p>

      {tasks.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <p className="text-muted-foreground text-sm">
              No tasks yet. Choose a strategy and generate the timeline first.
            </p>
          </CardContent>
        </Card>
      ) : (
        SECTIONS.map(([key, title]) => {
          const sectionTasks = applicable.filter((task) => task.section === key);
          if (sectionTasks.length === 0) return null;
          return (
            <Card key={key}>
              <CardHeader>
                <CardTitle className="text-base">{title}</CardTitle>
                <CardDescription>
                  {sectionTasks.filter((task) => task.status === "completed").length} of{" "}
                  {sectionTasks.length} done
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {sectionTasks.map((task) => (
                    <li key={task.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span
                          className={`min-w-0 flex-1 font-medium ${
                            task.status === "completed"
                              ? "text-muted-foreground line-through"
                              : ""
                          }`}
                        >
                          {task.title}
                        </span>
                        <Badge
                          variant={task.requiredLevel === "required" ? "default" : "outline"}
                        >
                          {task.requiredLevel}
                        </Badge>
                        {task.channel !== "all" ? (
                          <Badge variant="secondary">{task.channel}</Badge>
                        ) : null}
                        {task.dueDate ? (
                          <span className="text-muted-foreground text-xs">
                            due {task.dueDate.toLocaleDateString()}
                          </span>
                        ) : null}
                        {task.source === "user" ? (
                          <DeleteTaskButton taskId={task.id} taskTitle={task.title} />
                        ) : null}
                      </div>
                      {task.description ? (
                        <p className="text-muted-foreground mt-1 text-xs">{task.description}</p>
                      ) : null}
                      <div className="mt-2">
                        <TaskStatusControl
                          taskId={task.id}
                          status={task.status}
                          evidenceUrl={task.evidenceUrl}
                          evidenceNote={task.evidenceNote}
                          taskTitle={task.title}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })
      )}

      {excluded.length > 0 ? (
        <details className="rounded-lg border p-4">
          <summary className="text-muted-foreground cursor-pointer text-sm font-medium">
            Not part of your selected strategy ({excluded.length})
          </summary>
          <ul className="text-muted-foreground mt-2 space-y-1 text-sm">
            {excluded.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">{task.title}</span>
                <Badge variant="outline">
                  {task.outdatedTemplate === 1 ? "outdated" : task.channel}
                </Badge>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add your own task</CardTitle>
          <CardDescription>
            Custom tasks survive every timeline regeneration and can be deleted any time.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AddTaskForm projectId={projectId} />
        </CardContent>
      </Card>
    </div>
  );
}
