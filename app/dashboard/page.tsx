import Link from "next/link";
import { currentUser } from "@clerk/nextjs/server";
import {
  ArrowRight,
  BookOpen,
  Crown,
  FileDown,
  Library,
  PenLine,
  Plus,
} from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { getDashboardSummary } from "@/lib/db/queries";
import { listRecentActivity } from "@/lib/db/projects";
import { logSafely } from "@/lib/actions/action-result";
import { resources } from "@/lib/resources";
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
import { GettingStartedChecklist } from "@/components/dashboard/getting-started-checklist";
import { getEditingTotals, getWritingTotals } from "@/lib/db/manuscript";
import { formatWordCount } from "@/lib/manuscript/stats";

type Activity = Awaited<ReturnType<typeof listRecentActivity>>[number];

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(date);
}

export default async function DashboardOverviewPage() {
  const { clerkUserId } = await requireAuth();
  const user = await currentUser();
  const summary = await getDashboardSummary(clerkUserId);
  const userId = await getCurrentUserId();

  let activity: Activity[] = [];
  let writingTotals = { words: 0, chapters: 0, approved: 0 };
  let editingTotals = { openFindings: 0, blockingFindings: 0, exports: 0 };
  if (userId) {
    try {
      activity = await listRecentActivity(userId);
    } catch (error) {
      logSafely("dashboard-activity", error);
    }
    try {
      // Totals across every book, from stored word counts the server
      // computed — never a figure a browser reported.
      writingTotals = await getWritingTotals(userId);
    } catch (error) {
      logSafely("dashboard-writing-totals", error);
    }
    try {
      editingTotals = await getEditingTotals(userId);
    } catch (error) {
      logSafely("dashboard-editing-totals", error);
    }
  }

  const firstName = user?.firstName ?? "there";
  const projectCount = summary?.projectCount ?? 0;
  const resourcesCompleted = summary?.resourcesCompleted ?? 0;
  const vaultProgress = Math.round((resourcesCompleted / resources.length) * 100);
  const planningProgress = summary?.latestPlanningProgress ?? 0;
  const isFounder = summary?.access?.founderStatus ?? false;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Welcome back, {firstName}!</h1>
          <p className="text-muted-foreground mt-1">
            Here&apos;s where your books and launch resources stand.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/projects/new">
            <Plus className="size-4" aria-hidden="true" />
            Start a New Book
          </Link>
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <BookOpen className="text-primary size-5" aria-hidden="true" />
            <CardTitle className="mt-2">My Books</CardTitle>
            <CardDescription>
              {projectCount === 0
                ? "You haven't started a book yet."
                : `${projectCount} book${projectCount === 1 ? "" : "s"} in progress.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {projectCount > 0 && (
              <>
                <Progress
                  value={planningProgress}
                  aria-label={`Latest book planning progress: ${planningProgress} percent`}
                />
                <p className="text-muted-foreground text-sm">
                  Latest plan is {planningProgress}% complete
                </p>
              </>
            )}
            <Button variant="outline" size="sm" asChild className="self-start">
              <Link href="/dashboard/projects">
                View books
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        {writingTotals.chapters > 0 ? (
          <Card>
            <CardHeader>
              <PenLine className="text-primary size-5" aria-hidden="true" />
              <CardTitle className="mt-2">Words written</CardTitle>
              <CardDescription>
                {formatWordCount(writingTotals.words)} words across {writingTotals.chapters}{" "}
                chapter{writingTotals.chapters === 1 ? "" : "s"}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Progress
                value={
                  writingTotals.chapters > 0
                    ? (writingTotals.approved / writingTotals.chapters) * 100
                    : 0
                }
                aria-label="Chapters approved"
              />
              <p className="text-muted-foreground text-sm">
                {writingTotals.approved} of {writingTotals.chapters} chapters approved
              </p>
            </CardContent>
          </Card>
        ) : null}

        {editingTotals.openFindings > 0 || editingTotals.exports > 0 ? (
          <Card>
            <CardHeader>
              <FileDown className="text-primary size-5" aria-hidden="true" />
              <CardTitle className="mt-2">Editing and export</CardTitle>
              <CardDescription>
                {editingTotals.openFindings > 0
                  ? `${editingTotals.openFindings} issue${editingTotals.openFindings === 1 ? "" : "s"} to look at`
                  : "Nothing outstanding"}
                {editingTotals.exports > 0
                  ? ` · ${editingTotals.exports} export${editingTotals.exports === 1 ? "" : "s"} generated`
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {editingTotals.blockingFindings > 0 ? (
                <p className="text-sm">
                  {editingTotals.blockingFindings} would appear in a published book, such as
                  an unresolved placeholder.
                </p>
              ) : null}
              <Button variant="outline" size="sm" asChild className="self-start">
                <Link href="/dashboard/projects">
                  Open a book
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <Library className="text-primary size-5" aria-hidden="true" />
            <CardTitle className="mt-2">Resource Vault</CardTitle>
            <CardDescription>
              {resourcesCompleted} of {resources.length} resources completed
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Progress value={vaultProgress} aria-label="Resource Vault progress" />
            <Button variant="outline" size="sm" asChild className="self-start">
              <Link href="/dashboard/resources">
                Open the vault
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Crown className="text-primary size-5" aria-hidden="true" />
            <CardTitle className="mt-2">Founder Access</CardTitle>
            <CardDescription>
              {isFounder
                ? "You have lifetime Founder Bundle access."
                : "Founder Bundle access is coming soon."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant={isFounder ? "default" : "secondary"}>
              {isFounder ? "Founder" : "Free account"}
            </Badge>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GettingStartedChecklist
          hasProject={projectCount > 0}
          planningProgress={planningProgress}
        />
        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Your latest work across all books.</CardDescription>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No activity yet. Start a new book to see your progress here.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {activity.map((entry) => (
                  <li key={entry.id} className="flex flex-col gap-0.5">
                    <Link
                      href={`/dashboard/projects/${entry.projectId}`}
                      className="text-sm font-medium hover:underline"
                    >
                      {entry.description}
                    </Link>
                    <span className="text-muted-foreground text-xs">
                      {formatDate(entry.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
