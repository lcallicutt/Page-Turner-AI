import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { emailMessages, launchMilestones, launchTasks, socialPosts } from "@/db/schema";
import type { LaunchTask } from "@/db/schema";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LaunchNav } from "@/components/launch/nav";
import { TaskDateControls } from "@/components/launch/task-controls";
import { loadLaunchPage } from "@/lib/launch/page-guard";
import { taskIsApplicable } from "@/lib/launch/launch-service";

export const metadata: Metadata = { title: "Launch Calendar" };

interface CalendarEntry {
  kind: "task" | "milestone" | "email" | "social";
  date: Date | null;
  title: string;
  detail: string;
  href?: string;
  task?: LaunchTask;
}

const dateKey = (date: Date) => date.toISOString().slice(0, 10);

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const base = `/dashboard/projects/${projectId}/launch`;
  const db = getDb();

  const [tasks, milestones, emails, posts] = await Promise.all([
    db
      .select()
      .from(launchTasks)
      .where(and(eq(launchTasks.launchProfileId, profile.id), eq(launchTasks.userId, userId)))
      .orderBy(asc(launchTasks.dueDate), asc(launchTasks.sortOrder)),
    db
      .select()
      .from(launchMilestones)
      .where(
        and(
          eq(launchMilestones.launchProfileId, profile.id),
          eq(launchMilestones.userId, userId),
        ),
      )
      .orderBy(asc(launchMilestones.sortOrder)),
    db
      .select()
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.projectId, projectId),
          eq(emailMessages.userId, userId),
          eq(emailMessages.isCurrent, 1),
          isNotNull(emailMessages.scheduledFor),
        ),
      ),
    db
      .select()
      .from(socialPosts)
      .where(
        and(
          eq(socialPosts.projectId, projectId),
          eq(socialPosts.userId, userId),
          eq(socialPosts.isCurrent, 1),
          isNotNull(socialPosts.scheduledFor),
        ),
      ),
  ]);

  const applicableTasks = tasks.filter((task) =>
    taskIsApplicable(task, profile.selectedChannels),
  );
  const now = new Date();
  const overdue = applicableTasks.filter(
    (task) =>
      task.dueDate !== null &&
      task.dueDate < now &&
      task.status !== "completed" &&
      task.status !== "skipped",
  );
  const overdueIds = new Set(overdue.map((task) => task.id));

  const entries: CalendarEntry[] = [
    ...applicableTasks
      .filter((task) => !overdueIds.has(task.id))
      .map((task): CalendarEntry => ({
        kind: "task",
        date: task.dueDate,
        title: task.title,
        detail: task.section,
        task,
      })),
    ...milestones.map((milestone): CalendarEntry => ({
      kind: "milestone",
      date: milestone.targetDate,
      title: milestone.title,
      detail: milestone.status,
    })),
    ...emails.map((message): CalendarEntry => ({
      kind: "email",
      date: message.scheduledFor,
      title: message.subjectLine ?? `Email ${message.sequenceNumber}`,
      detail: `planned send · ${message.status.replace(/_/g, " ")}`,
      href: `${base}/emails/${message.emailCampaignId}`,
    })),
    ...posts.map((post): CalendarEntry => ({
      kind: "social",
      date: post.scheduledFor,
      title: `${post.platform}: ${post.postKey}`,
      detail: `planned post · ${post.status.replace(/_/g, " ")}`,
      href: `${base}/social/${post.socialCampaignId}`,
    })),
  ];

  const dated = new Map<string, CalendarEntry[]>();
  const unscheduled: CalendarEntry[] = [];
  for (const entry of entries) {
    if (!entry.date) {
      unscheduled.push(entry);
      continue;
    }
    const key = dateKey(entry.date);
    const list = dated.get(key) ?? [];
    list.push(entry);
    dated.set(key, list);
  }
  const sortedDates = Array.from(dated.keys()).sort();

  const renderEntry = (entry: CalendarEntry, index: number) => (
    <li
      key={`${entry.kind}-${index}-${entry.title}`}
      className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
    >
      <Badge variant={entry.kind === "milestone" ? "default" : "outline"}>{entry.kind}</Badge>
      <span className="min-w-0 flex-1">
        {entry.href ? (
          <Link href={entry.href} className="hover:underline">
            {entry.title}
          </Link>
        ) : (
          entry.title
        )}
      </span>
      <span className="text-muted-foreground text-xs">{entry.detail.replace(/_/g, " ")}</span>
      {entry.task ? (
        <div className="w-full">
          <TaskDateControls
            taskId={entry.task.id}
            dueDate={entry.task.dueDate ? dateKey(entry.task.dueDate) : null}
            status={entry.task.status}
            taskTitle={entry.task.title}
          />
        </div>
      ) : null}
    </li>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch calendar</h1>
      <LaunchNav projectId={projectId} current="/calendar" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Agenda</CardTitle>
          <CardDescription>
            Tasks, milestones, and your planned email and social dates in one list. Move a task
            with the buttons or the date field — everything works from the keyboard.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {overdue.length > 0 ? (
            <section>
              <h3 className="text-destructive text-sm font-semibold">
                Overdue ({overdue.length})
              </h3>
              <ul className="mt-1 space-y-1 text-sm">
                {overdue.map((task, index) =>
                  renderEntry(
                    {
                      kind: "task",
                      date: task.dueDate,
                      title: task.title,
                      detail: `was due ${task.dueDate?.toLocaleDateString()}`,
                      task,
                    },
                    index,
                  ),
                )}
              </ul>
            </section>
          ) : null}

          {sortedDates.length === 0 && overdue.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nothing scheduled yet. Generate the timeline or set dates on the checklist.
            </p>
          ) : (
            sortedDates.map((key) => (
              <section key={key}>
                <h3 className="text-sm font-semibold">
                  {new Date(`${key}T12:00:00Z`).toLocaleDateString(undefined, {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </h3>
                <ul className="mt-1 space-y-1 text-sm">
                  {(dated.get(key) ?? []).map(renderEntry)}
                </ul>
              </section>
            ))
          )}

          {unscheduled.length > 0 ? (
            <section>
              <h3 className="text-sm font-semibold">Unscheduled</h3>
              <ul className="mt-1 space-y-1 text-sm">{unscheduled.map(renderEntry)}</ul>
            </section>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
