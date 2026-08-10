import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { LaunchNav } from "@/components/launch/nav";
import { loadLaunchPage } from "@/lib/launch/page-guard";
import { deriveLaunchState } from "@/lib/launch/launch-service";
import { LAUNCH_WEIGHTS } from "@/lib/launch/readiness";

export const metadata: Metadata = { title: "Launch Readiness" };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { userId, profile } = await loadLaunchPage(projectId);
  if (!profile) redirect(`/dashboard/projects/${projectId}/launch`);
  const derived = await deriveLaunchState(projectId, userId);
  const percent = Math.round(derived.completion * 100);
  const { state } = derived;

  const rows: { label: string; weight: number; applicable: boolean; done: boolean }[] = [
    {
      label: "Strategy selected",
      weight: LAUNCH_WEIGHTS.strategySelected,
      applicable: true,
      done: state.strategySelected,
    },
    {
      label: "Timeline created",
      weight: LAUNCH_WEIGHTS.timelineCreated,
      applicable: true,
      done: state.timelineCreated,
    },
    {
      label: "Checklist initialized",
      weight: LAUNCH_WEIGHTS.checklistInitialized,
      applicable: true,
      done: state.checklistInitialized,
    },
    {
      label: "Book and listing ready",
      weight: LAUNCH_WEIGHTS.bookListingReady,
      applicable: true,
      done: state.bookListingReady,
    },
    {
      label: "Launch assets ready",
      weight: LAUNCH_WEIGHTS.assetsReady,
      applicable: true,
      done: state.assetsReady,
    },
    {
      label: "Email campaign prepared",
      weight: LAUNCH_WEIGHTS.emailPrepared,
      applicable: state.emailApplicable,
      done: state.emailPrepared,
    },
    {
      label: "Social campaign prepared",
      weight: LAUNCH_WEIGHTS.socialPrepared,
      applicable: state.socialApplicable,
      done: state.socialPrepared,
    },
    {
      label: "Launch-team outreach prepared",
      weight: LAUNCH_WEIGHTS.outreachPrepared,
      applicable: state.outreachApplicable,
      done: state.outreachPrepared,
    },
    {
      label: "Honest review workflow prepared",
      weight: LAUNCH_WEIGHTS.reviewWorkflowPrepared,
      applicable: state.reviewsApplicable,
      done: state.reviewWorkflowPrepared,
    },
    {
      label: "Launch day complete",
      weight: LAUNCH_WEIGHTS.launchDayComplete,
      applicable: true,
      done: state.launchDayComplete,
    },
    {
      label: "Post-launch follow-up complete",
      weight: LAUNCH_WEIGHTS.postLaunchComplete,
      applicable: true,
      done: state.postLaunchComplete,
    },
    {
      label: "Results recorded",
      weight: LAUNCH_WEIGHTS.resultsRecorded,
      applicable: true,
      done: state.resultsRecorded,
    },
    {
      label: "Retrospective completed",
      weight: LAUNCH_WEIGHTS.retrospectiveCompleted,
      applicable: true,
      done: state.retrospectiveCompleted,
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <h1 className="text-2xl font-semibold">Launch readiness</h1>
      <LaunchNav projectId={projectId} current="/readiness" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Preparation progress: {percent}%</CardTitle>
          <CardDescription>
            Computed from saved work over the components that apply to your selected strategy.
            Components you excluded do not count for or against you.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={percent} aria-label={`Preparation ${percent} percent`} />
          <ul className="space-y-2 text-sm">
            {rows.map((row) => (
              <li
                key={row.label}
                className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 ${
                  row.applicable ? "" : "opacity-60"
                }`}
              >
                <Badge
                  variant={!row.applicable ? "outline" : row.done ? "default" : "secondary"}
                >
                  {!row.applicable ? "excluded" : row.done ? "done" : "open"}
                </Badge>
                <span className="min-w-0 flex-1">{row.label}</span>
                {!row.applicable ? (
                  <span className="text-muted-foreground text-xs">
                    Not part of your selected strategy
                  </span>
                ) : null}
                <span className="text-muted-foreground text-xs">weight {row.weight}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open warnings and blockers</CardTitle>
          <CardDescription>
            Warnings advise; only blocking issues gate a launch.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {derived.issues.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nothing open right now.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {derived.issues.map((issue, index) => (
                <li key={index}>
                  <Link href={issue.href} className="hover:underline">
                    <Badge
                      variant={issue.severity === "blocking" ? "destructive" : "secondary"}
                      className="mr-2"
                    >
                      {issue.severity}
                    </Badge>
                    {issue.message}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
