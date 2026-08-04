import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, Circle, History, Settings, Sparkles } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProjectWithPlan, touchProjectOpened } from "@/lib/db/projects";
import { findAcceptedPositioning } from "@/lib/db/ai";
import { findManuscript, listChapterSummaries } from "@/lib/db/manuscript";
import { calculateManuscriptStats, formatWordCount } from "@/lib/manuscript/stats";
import { calculateEditingState } from "@/lib/manuscript/editing-progress";
import {
  derivePublishingState,
  findPublishingProfile,
} from "@/lib/publishing/publishing-service";
import {
  calculatePublishingCompletion,
  nextPublishingAction,
} from "@/lib/publishing/readiness";
import { countFindings } from "@/lib/manuscript/findings-service";
import { deriveLaunchState } from "@/lib/launch/launch-service";
import { nextLaunchAction } from "@/lib/launch/readiness";
import { listExports } from "@/lib/exports/export-service";
import {
  calculateEditingCompletion,
  calculatePlanningProgress,
  getStepRequirements,
} from "@/lib/planning/progress";
import { PLANNING_STEPS } from "@/lib/planning/steps";
import { BOOK_TYPES, PROJECT_STATUSES } from "@/lib/validations/project";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export const metadata: Metadata = {
  title: "Project Overview",
};

function label(options: readonly { value: string; label: string }[], value: string) {
  return options.find((option) => option.value === value)?.label ?? value;
}

export default async function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) notFound();

  const { project, plan, chapters } = loaded;
  await touchProjectOpened(projectId, userId);

  const planningProgress = calculatePlanningProgress(plan, chapters);
  const requirements = getStepRequirements(plan, chapters);
  const nextStep = PLANNING_STEPS.find((step) => !requirements[step.key]) ?? PLANNING_STEPS[0];

  const acceptedPositioning = await findAcceptedPositioning(projectId, userId);

  // Manuscript figures come from stored, server-computed word counts.
  const manuscript = await findManuscript(projectId, userId);
  const manuscriptStats = manuscript
    ? calculateManuscriptStats(
        await listChapterSummaries(projectId, userId),
        manuscript.targetWordCount,
      )
    : null;
  // Editing state is derived from stored rows on every render, like every
  // other progress figure — never from anything the browser sent.
  const editingState = manuscript
    ? await calculateEditingState(manuscript.id, projectId, userId)
    : null;
  const editingPercent = editingState
    ? Math.round(calculateEditingCompletion(editingState) * 100)
    : 0;
  const findings = manuscript ? await countFindings(manuscript.id, userId) : null;
  const exports = manuscript ? await listExports(projectId, userId, 3) : [];

  const publishingProfile = await findPublishingProfile(projectId, userId);
  const publishing = publishingProfile
    ? await derivePublishingState(projectId, userId, { withIssues: false })
    : null;
  const publishingPercent = publishing
    ? Math.round(calculatePublishingCompletion(publishing.state) * 100)
    : 0;

  // Launch state composes with the publishing derivation already made
  // above, avoiding a duplicate set of queries.
  const launch = await deriveLaunchState(projectId, userId, {
    withIssues: false,
    ...(publishing ? { publishing } : {}),
  });
  const launchPercent = Math.round(launch.completion * 100);
  const launchNext = launch.profile
    ? nextLaunchAction(launch.state, `/dashboard/projects/${projectId}`, {
        blockingFindingsCount: launch.blockingFindingsCount,
        publishingReadyForUpload: launch.publishing.readyForUpload,
        bookLive: launch.publishing.bookLive,
        primaryLinkPresent: Boolean(launch.profile.primarySalesUrl),
      })
    : null;

  const aiSteps = [
    {
      href: `/dashboard/projects/${projectId}/ai-positioning`,
      title: "AI Positioning",
      done: acceptedPositioning !== null,
      doneLabel: "Accepted",
    },
    {
      href: `/dashboard/projects/${projectId}/titles`,
      title: "Title Generator",
      done: project.selectedTitle !== null,
      doneLabel: "Selected",
    },
    {
      href: `/dashboard/projects/${projectId}/outline`,
      title: "Outline Builder",
      done: project.outlineStatus === "approved",
      doneLabel: "Approved",
      inProgress: project.outlineStatus === "draft",
    },
    {
      href: `/dashboard/projects/${projectId}/manuscript`,
      title: "Chapter Writing Studio",
      // "Done" means every chapter approved, not merely drafted — the
      // same bar the manuscript status uses.
      done:
        manuscriptStats !== null &&
        manuscriptStats.approvedCount === manuscriptStats.chapterCount &&
        manuscriptStats.chapterCount > 0,
      doneLabel: "Complete",
      inProgress: manuscriptStats !== null && manuscriptStats.startedCount > 0,
    },
    {
      href: `/dashboard/projects/${projectId}/manuscript/review`,
      title: "Editing, Formatting & Export",
      // Complete means the whole stage, not merely that a file exists.
      // Exporting an unreviewed manuscript is not finishing one.
      done: editingPercent === 100,
      doneLabel: "Complete",
      inProgress: editingPercent > 0,
    },
    {
      href: `/dashboard/projects/${projectId}/publishing`,
      title: "Publishing Preparation",
      done: publishing !== null && publishing.publishedVerified,
      doneLabel: "Published & verified",
      inProgress: publishingPercent > 0,
    },
    {
      href: `/dashboard/projects/${projectId}/launch`,
      title: "Launch Planning",
      done: launch.completion >= 1,
      doneLabel: "Complete",
      inProgress: launch.profile !== null && launch.completion < 1,
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{project.title}</h1>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">{label(BOOK_TYPES, project.bookType)}</Badge>
            <Badge variant="outline">{label(PROJECT_STATUSES, project.status)}</Badge>
            {plan?.planningCompletedAt && <Badge>Planning complete</Badge>}
          </div>
          {project.internalDescription && (
            <p className="text-muted-foreground max-w-prose text-sm">
              {project.internalDescription}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/dashboard/projects/${projectId}/settings`}>
            <Settings className="size-4" aria-hidden="true" />
            Settings
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Planning progress</h2>
          </CardTitle>
          <CardDescription>
            {planningProgress}% of your book plan is complete. Planning is the opening stretch
            of the full publishing journey — the AI tools below build on it.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <Progress
            value={planningProgress}
            aria-label={`Planning progress: ${planningProgress} percent complete`}
          />

          <ol className="flex flex-col gap-1">
            {PLANNING_STEPS.map((step) => {
              const isDone = requirements[step.key];
              return (
                <li key={step.key}>
                  <Link
                    href={
                      step.key === "plan-summary"
                        ? `/dashboard/projects/${projectId}/summary`
                        : `/dashboard/projects/${projectId}/plan?step=${step.key}`
                    }
                    className="hover:bg-accent/50 flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors"
                  >
                    {isDone ? (
                      <Check className="text-primary size-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle
                        className="text-muted-foreground size-4 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="flex-1">{step.title}</span>
                    <span className="text-muted-foreground text-xs">
                      {isDone ? "Complete" : "Not finished"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>

          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link
                href={
                  nextStep.key === "plan-summary"
                    ? `/dashboard/projects/${projectId}/summary`
                    : `/dashboard/projects/${projectId}/plan?step=${nextStep.key}`
                }
              >
                Continue planning
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/dashboard/projects/${projectId}/summary`}>View plan summary</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {manuscriptStats !== null && manuscriptStats.chapterCount > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Manuscript</h2>
            </CardTitle>
            <CardDescription>
              {formatWordCount(manuscriptStats.totalWords)} words written across{" "}
              {manuscriptStats.chapterCount} chapters · {manuscriptStats.draftedCount} drafted ·{" "}
              {manuscriptStats.approvedCount} approved
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={`/dashboard/projects/${projectId}/manuscript`}>
                Open the writing studio
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {editingState !== null && manuscriptStats !== null && manuscriptStats.startedCount > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Editing and export</h2>
            </CardTitle>
            <CardDescription>
              {findings && findings.open > 0
                ? `${findings.open} issue${findings.open === 1 ? "" : "s"} to look at`
                : editingState.reviewRun
                  ? "Nothing outstanding from your last check"
                  : "Your manuscript has not been checked yet"}
              {exports.length > 0
                ? ` · ${exports.length} export${exports.length === 1 ? "" : "s"} generated`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Progress
              value={editingPercent}
              aria-label={`Editing and formatting: ${editingPercent} percent complete`}
            />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href={`/dashboard/projects/${projectId}/manuscript/review`}>
                  Open the review workspace
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/dashboard/projects/${projectId}/exports`}>Exports</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {publishingProfile && publishing ? (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Publishing preparation</h2>
            </CardTitle>
            <CardDescription>
              {publishingProfile.formats.length > 0
                ? `Preparing: ${publishingProfile.formats.join(", ")}`
                : "No formats selected yet"}{" "}
              · status {publishingProfile.publishingStatus.replace(/_/g, " ")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Progress
              value={publishingPercent}
              aria-label={`Publishing preparation: ${publishingPercent} percent complete`}
            />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link
                  href={
                    nextPublishingAction(publishing.state, `/dashboard/projects/${projectId}`, {
                      blockingFindingsCount: publishing.blockingFindingsCount,
                    }).href
                  }
                >
                  {
                    nextPublishingAction(publishing.state, `/dashboard/projects/${projectId}`, {
                      blockingFindingsCount: publishing.blockingFindingsCount,
                    }).label
                  }
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/dashboard/projects/${projectId}/publishing`}>
                  Open publishing
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {launch.profile && launchNext ? (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Launch preparation</h2>
            </CardTitle>
            <CardDescription>
              Status {launch.profile.launchStatus.replace(/_/g, " ")} · {launchPercent}% of your
              selected launch journey prepared
              {launch.readyToLaunch ? " · ready to launch" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Progress
              value={launchPercent}
              aria-label={`Launch preparation: ${launchPercent} percent complete`}
            />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href={launchNext.href}>
                  {launchNext.label}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/dashboard/projects/${projectId}/launch`}>Open launch</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle asChild>
              <h2 className="text-lg">AI tools</h2>
            </CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/dashboard/projects/${projectId}/generations`}>
                <History className="size-4" aria-hidden="true" />
                Generation history
              </Link>
            </Button>
          </div>
          <CardDescription>
            Sharpen your positioning, choose a title, build your outline, write the chapters,
            edit and export, then prepare publishing and your launch — each step works from what
            you&apos;ve already written.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-1">
            {aiSteps.map((step) => (
              <li key={step.href}>
                <Link
                  href={step.href}
                  className="hover:bg-accent/50 flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors"
                >
                  {step.done ? (
                    <Check className="text-primary size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Sparkles
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="flex-1">{step.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {step.done
                      ? step.doneLabel
                      : "inProgress" in step && step.inProgress
                        ? "Draft"
                        : "Not started"}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
