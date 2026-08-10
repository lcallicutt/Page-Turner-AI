import type { Metadata } from "next";
import Link from "next/link";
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
import { GenerateTimelineButton } from "@/components/launch/generate-timeline-button";
import { loadLaunchPage } from "@/lib/launch/page-guard";
import { STAGE_OFFSETS, type LaunchStage } from "@/lib/launch/timeline-templates";

export const metadata: Metadata = { title: "Launch Timeline" };

const STAGE_LABELS: Record<LaunchStage, string> = {
  foundation: "Foundation",
  preparation: "Preparation",
  promotion: "Promotion",
  countdown: "Countdown",
  launch_day: "Launch day",
  follow_up: "Follow-up",
  ongoing: "Ongoing",
};

const dayLabel = (relativeDay: number | null) => {
  if (relativeDay === null) return "No template date";
  if (relativeDay === 0) return "Launch day";
  return relativeDay < 0
    ? `${Math.abs(relativeDay)} day${relativeDay === -1 ? "" : "s"} before`
    : `${relativeDay} day${relativeDay === 1 ? "" : "s"} after`;
};

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const base = `/dashboard/projects/${projectId}/launch`;

  const tasks = await getDb()
    .select()
    .from(launchTasks)
    .where(and(eq(launchTasks.launchProfileId, profile.id), eq(launchTasks.userId, userId)))
    .orderBy(asc(launchTasks.relativeDay), asc(launchTasks.sortOrder));

  const active = tasks.filter((task) => task.outdatedTemplate !== 1);
  const outdated = tasks.filter((task) => task.outdatedTemplate === 1);

  const groups = new Map<string, typeof active>();
  for (const task of active) {
    const key = dayLabel(task.relativeDay);
    const list = groups.get(key) ?? [];
    list.push(task);
    groups.set(key, list);
  }

  const stages = profile.launchType
    ? (Object.entries(STAGE_OFFSETS[profile.launchType]) as [LaunchStage, number | null][])
        .filter(([, offset]) => offset !== null)
        .sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0))
    : [];

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch timeline</h1>
      <LaunchNav projectId={projectId} current="/timeline" />

      {!profile.launchType ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Choose a strategy first</CardTitle>
            <CardDescription>
              The timeline is generated from your launch type, date, and time zone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href={`${base}/strategy`} className="text-sm underline">
              Choose your launch strategy
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {profile.launchType.replace(/_/g, "-")} plan
              </CardTitle>
              <CardDescription>
                {profile.timelineGeneratedAt
                  ? `Template ${profile.timelineTemplateVersion ?? "unknown"} · generated ${profile.timelineGeneratedAt.toLocaleDateString()}`
                  : "No timeline generated yet."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {stages.length > 0 ? (
                <ul className="flex flex-wrap gap-2 text-sm">
                  {stages.map(([stage, offset]) => (
                    <li key={stage} className="rounded-md border px-3 py-1">
                      <span className="font-medium">{STAGE_LABELS[stage]}</span>{" "}
                      <span className="text-muted-foreground text-xs">{dayLabel(offset)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">
                  A custom launch seeds the checklist core — you own every date.
                </p>
              )}
              <GenerateTimelineButton
                projectId={projectId}
                regenerate={Boolean(profile.timelineGeneratedAt)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Tasks by day</CardTitle>
              <CardDescription>
                Adjust individual dates on the calendar; work through statuses on the checklist.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {active.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No tasks yet — generate the timeline above.
                </p>
              ) : (
                Array.from(groups.entries()).map(([label, groupTasks]) => (
                  <div key={label}>
                    <h3 className="text-sm font-semibold">{label}</h3>
                    <ul className="mt-1 space-y-1 text-sm">
                      {groupTasks.map((task) => (
                        <li
                          key={task.id}
                          className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
                        >
                          <span className="min-w-0 flex-1">{task.title}</span>
                          <Badge variant="outline">{task.section}</Badge>
                          <Badge
                            variant={task.status === "completed" ? "default" : "secondary"}
                          >
                            {task.status.replace(/_/g, " ")}
                          </Badge>
                          <span className="text-muted-foreground text-xs">
                            {task.dueDate
                              ? `due ${task.dueDate.toLocaleDateString()}`
                              : "no date"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {outdated.length > 0 ? (
            <details className="rounded-lg border p-4">
              <summary className="cursor-pointer text-sm font-medium">
                Outdated tasks ({outdated.length}) — from an earlier plan, kept for your records
              </summary>
              <ul className="text-muted-foreground mt-2 space-y-1 text-sm">
                {outdated.map((task) => (
                  <li key={task.id} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1">{task.title}</span>
                    <Badge variant="outline">{task.status.replace(/_/g, " ")}</Badge>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}
