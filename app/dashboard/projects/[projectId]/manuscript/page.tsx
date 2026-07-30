import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BookOpen,
  Check,
  FileText,
  Library,
  ListChecks,
  PenLine,
  Settings2,
} from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript, listChapterSummaries } from "@/lib/db/manuscript";
import { detectOutlineDrift } from "@/lib/manuscript/service";
import { calculateManuscriptStats, formatWordCount } from "@/lib/manuscript/stats";
import { getUsageSummary } from "@/lib/ai/usage-service";
import { UsageSummaryCard } from "@/components/ai/usage-summary-card";
import { InitializeManuscriptButton } from "@/components/manuscript/initialize-manuscript-button";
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

export const metadata: Metadata = {
  title: "Manuscript",
};

const STATUS_LABELS = {
  "not-started": "Not started",
  drafting: "In progress",
  drafted: "Drafted",
  "in-review": "In review",
  approved: "Approved",
} as const;

const STATUS_VARIANTS = {
  "not-started": "outline",
  drafting: "secondary",
  drafted: "secondary",
  "in-review": "secondary",
  approved: "default",
} as const;

export default async function ManuscriptPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  // Ownership first: a project belonging to someone else is a 404, the
  // same as one that does not exist.
  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();

  const manuscript = await findManuscript(projectId, userId);

  if (!manuscript) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <header>
          <h1 className="text-2xl font-semibold">Chapter Writing Studio</h1>
          <p className="text-muted-foreground mt-1">
            Turn your approved outline into a written manuscript, one chapter at a time.
          </p>
        </header>

        <Card>
          <CardHeader>
            <CardTitle>Start your manuscript</CardTitle>
            <CardDescription>
              {project.outlineStatus === "approved"
                ? "Your outline is approved. We'll set up a chapter for each one, ready to write or draft."
                : "Approve your outline first — it's the plan your chapters get written against."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            {project.outlineStatus === "approved" ? (
              <InitializeManuscriptButton projectId={projectId} />
            ) : (
              <Button asChild>
                <Link href={`/dashboard/projects/${projectId}/outline/review`}>
                  Review and approve your outline
                </Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${projectId}/outline`}>Back to the outline</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [chapters, usage, drift] = await Promise.all([
    listChapterSummaries(projectId, userId),
    getUsageSummary(userId),
    detectOutlineDrift(projectId, userId),
  ]);

  // All numbers below come from stored, server-computed word counts.
  const stats = calculateManuscriptStats(chapters, manuscript.targetWordCount);

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{project.selectedTitle ?? project.title}</h1>
          <p className="text-muted-foreground mt-1">
            {stats.chapterCount} chapters · {formatWordCount(stats.totalWords)} words written
            {stats.targetWords ? ` of ${formatWordCount(stats.targetWords)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/projects/${projectId}/manuscript/writing-profile`}>
              <Settings2 className="mr-2 h-4 w-4" />
              Writing voice
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/projects/${projectId}/manuscript/sources`}>
              <Library className="mr-2 h-4 w-4" />
              Sources
            </Link>
          </Button>
          {/* Only offered once something has actually been written —
              reviewing an empty manuscript wastes the author's time. */}
          {stats.startedCount > 0 ? (
            <Button asChild size="sm">
              <Link href={`/dashboard/projects/${projectId}/manuscript/review`}>
                <ListChecks className="mr-2 h-4 w-4" />
                Review &amp; export
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      {drift.drifted ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950">
          <p className="font-medium text-amber-900 dark:text-amber-100">
            Your outline has changed since you started writing
          </p>
          <p className="mt-1 text-amber-800 dark:text-amber-200">
            This manuscript was set up from outline v{drift.seededVersion}; the current outline
            is v{drift.currentVersion}. Nothing has been changed for you — your chapters are
            exactly as you left them. Add or rename chapters yourself if you want to follow the
            new outline.
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={FileText}
          label="Words written"
          value={formatWordCount(stats.totalWords)}
          detail={
            stats.wordProgress !== null
              ? `${Math.round(stats.wordProgress * 100)}% of your target`
              : "No target set"
          }
        />
        <StatCard
          icon={PenLine}
          label="Chapters drafted"
          value={`${stats.draftedCount} / ${stats.chapterCount}`}
          detail={`${stats.startedCount} started`}
        />
        <StatCard
          icon={Check}
          label="Chapters approved"
          value={`${stats.approvedCount} / ${stats.chapterCount}`}
          detail={
            stats.approvedCount === stats.chapterCount ? "Manuscript complete" : "Keep going"
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            Chapters
          </CardTitle>
          <CardDescription>
            Open a chapter to write it yourself or draft it with AI.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {chapters.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              This manuscript has no chapters yet.
            </p>
          ) : (
            chapters.map((chapter) => {
              const percent =
                chapter.targetWordCount && chapter.targetWordCount > 0
                  ? Math.min(
                      Math.round((chapter.wordCount / chapter.targetWordCount) * 100),
                      100,
                    )
                  : null;
              return (
                <Link
                  key={chapter.id}
                  href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapter.id}`}
                  className="hover:bg-muted/50 flex flex-wrap items-center gap-3 rounded-lg border p-3 transition-colors"
                >
                  <span className="text-muted-foreground w-8 shrink-0 text-sm">
                    {chapter.chapterNumber}
                  </span>
                  <span className="min-w-0 flex-1 font-medium">{chapter.title}</span>
                  <span className="text-muted-foreground text-sm">
                    {formatWordCount(chapter.wordCount)} words
                    {percent !== null ? ` · ${percent}%` : ""}
                  </span>
                  <Badge variant={STATUS_VARIANTS[chapter.status]}>
                    {STATUS_LABELS[chapter.status]}
                  </Badge>
                </Link>
              );
            })
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Overall progress</CardTitle>
            <CardDescription>
              Chapter writing is worth 30 of your project&apos;s 100 points.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-sm">
                <span>Drafted</span>
                <span>{Math.round(stats.draftProgress * 100)}%</span>
              </div>
              <Progress value={stats.draftProgress * 100} />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-sm">
                <span>Approved</span>
                <span>{Math.round(stats.approvalProgress * 100)}%</span>
              </div>
              <Progress value={stats.approvalProgress * 100} />
            </div>
          </CardContent>
        </Card>

        <UsageSummaryCard usage={usage} />
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="text-muted-foreground flex items-center gap-2">
          <Icon className="h-4 w-4" />
          <span className="text-sm">{label}</span>
        </div>
        <p className="mt-2 text-2xl font-semibold">{value}</p>
        <p className="text-muted-foreground text-sm">{detail}</p>
      </CardContent>
    </Card>
  );
}
