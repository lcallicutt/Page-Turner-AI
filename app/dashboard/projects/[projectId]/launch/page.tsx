import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LaunchNav } from "@/components/launch/nav";
import { StartLaunchButton } from "@/components/launch/start-button";
import { LifecycleButtons } from "@/components/launch/lifecycle-buttons";
import { loadLaunchPage } from "@/lib/launch/page-guard";
import { deriveLaunchState } from "@/lib/launch/launch-service";
import { nextLaunchAction } from "@/lib/launch/readiness";

export const metadata: Metadata = { title: "Launch Planning" };

/**
 * The launch overview: entry gate, publication status, the next action,
 * preparation progress, and per-area status — all derived from saved
 * rows, never from anything a browser claimed.
 */
export default async function LaunchPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { userId, project, profile } = await loadLaunchPage(projectId);
  const base = `/dashboard/projects/${projectId}`;

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <h1 className="text-2xl font-semibold">Launch planning</h1>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Plan the launch of your book</CardTitle>
            <CardDescription>
              A strategy, a timeline, a checklist, and drafts for your emails, posts, and
              outreach — prepared here, sent and posted by you in your own tools. Nothing is
              published or messaged on your behalf, and no outcome is promised.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-muted-foreground text-sm">
              You can start planning before the book is published — the workspace tells you
              which parts wait for a live listing.
            </p>
            <StartLaunchButton projectId={projectId} />
          </CardContent>
        </Card>
      </div>
    );
  }

  const derived = await deriveLaunchState(projectId, userId);
  const percent = Math.round(derived.completion * 100);
  const next = nextLaunchAction(derived.state, base, {
    blockingFindingsCount: derived.blockingFindingsCount,
    publishingReadyForUpload: derived.publishing.readyForUpload,
    bookLive: derived.publishing.bookLive,
    primaryLinkPresent: Boolean(profile.primarySalesUrl),
  });

  const publicationLine = derived.publishing.bookLive
    ? "Book live"
    : derived.publishing.listingVerified
      ? "Listing verified"
      : derived.publishing.readyForUpload
        ? "Publication-ready — the book is prepared for upload"
        : "Preparing before publication";

  const areas: { label: string; applicable: boolean; prepared: boolean }[] = [
    {
      label: "Email",
      applicable: derived.state.emailApplicable,
      prepared: derived.state.emailPrepared,
    },
    {
      label: "Social",
      applicable: derived.state.socialApplicable,
      prepared: derived.state.socialPrepared,
    },
    {
      label: "Outreach",
      applicable: derived.state.outreachApplicable,
      prepared: derived.state.outreachPrepared,
    },
    {
      label: "Reviews",
      applicable: derived.state.reviewsApplicable,
      prepared: derived.state.reviewWorkflowPrepared,
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <header>
        <h1 className="text-2xl font-semibold">{project.selectedTitle ?? project.title}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Launch planning · status: {profile.launchStatus.replace(/_/g, " ")} ·{" "}
          {publicationLine}
        </p>
      </header>
      <LaunchNav projectId={projectId} current="" />

      <Card className="border-primary/40 bg-primary/5">
        <CardHeader>
          <CardTitle className="text-base">Next: {next.label}</CardTitle>
        </CardHeader>
        <CardContent>
          <Button asChild size="sm">
            <Link href={next.href}>Go</Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Where you stand</CardTitle>
          <CardDescription>
            Preparation progress covers only the channels you selected. &ldquo;Ready to
            launch&rdquo; means every required, applicable item is done and no publishing
            blocker remains.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={percent} aria-label={`Preparation ${percent} percent complete`} />
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="secondary">Preparation {percent}%</Badge>
            <Badge variant={derived.readyToLaunch ? "default" : "outline"}>
              {derived.readyToLaunch ? "Ready to launch" : "Not yet ready to launch"}
            </Badge>
            <Badge variant="outline">
              {derived.taskCounts.completed}/{derived.taskCounts.applicable} tasks done
            </Badge>
            {derived.taskCounts.overdue > 0 ? (
              <Badge variant="destructive">{derived.taskCounts.overdue} overdue</Badge>
            ) : null}
          </div>
          <ul className="flex flex-wrap gap-2 text-sm">
            {areas.map((area) => (
              <li key={area.label}>
                <Badge variant={area.prepared ? "default" : "outline"}>
                  {area.label}:{" "}
                  {!area.applicable
                    ? "not selected"
                    : area.prepared
                      ? "prepared"
                      : "in preparation"}
                </Badge>
              </li>
            ))}
          </ul>
          {derived.issues.length > 0 ? (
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
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Record what happened</CardTitle>
          <CardDescription>
            When the book goes live or the launch starts, record it here so your timeline and
            history stay honest.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LifecycleButtons
            projectId={projectId}
            launchStatus={profile.launchStatus}
            bookLive={derived.publishing.bookLive}
          />
        </CardContent>
      </Card>
    </div>
  );
}
