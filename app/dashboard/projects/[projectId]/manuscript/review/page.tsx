import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Check,
  FileDown,
  ListChecks,
  Palette,
  ScrollText,
} from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript, listChapterSummaries } from "@/lib/db/manuscript";
import { countFindings, listReviewRuns } from "@/lib/manuscript/findings-service";
import { listMatter } from "@/lib/manuscript/matter-service";
import { calculateEditingState } from "@/lib/manuscript/editing-progress";
import { calculateEditingCompletion } from "@/lib/planning/progress";
import { calculateManuscriptStats, formatWordCount } from "@/lib/manuscript/stats";
import { listExports } from "@/lib/exports/export-service";
import { AiReviewPanel } from "@/components/review/ai-review-panel";
import { RunChecksButton } from "@/components/review/run-checks-button";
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

export const metadata: Metadata = { title: "Manuscript Review" };

/**
 * The review workspace.
 *
 * Every figure on this page is computed server-side from stored rows.
 * Chapter bodies are deliberately *not* loaded — the summary query
 * excludes content, and version history is not touched at all, because a
 * dashboard should not move a whole book across the wire.
 */
export default async function ManuscriptReviewPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await requireAuth();
  const { projectId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const project = await findOwnedProject(projectId, userId);
  if (!project) notFound();

  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <h1 className="text-2xl font-semibold">Manuscript review</h1>
        <Card>
          <CardHeader>
            <CardTitle>No manuscript yet</CardTitle>
            <CardDescription>
              Start writing your chapters before reviewing them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={`/dashboard/projects/${projectId}/manuscript`}>
                Open the writing studio
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [chapters, findings, front, back, runs, exports] = await Promise.all([
    listChapterSummaries(projectId, userId),
    countFindings(manuscript.id, userId),
    listMatter(manuscript.id, userId, "front"),
    listMatter(manuscript.id, userId, "back"),
    listReviewRuns(manuscript.id, userId, 5),
    listExports(projectId, userId, 5),
  ]);

  const stats = calculateManuscriptStats(chapters, manuscript.targetWordCount);
  const editingState = await calculateEditingState(manuscript.id, projectId, userId);
  const editingPercent = Math.round(calculateEditingCompletion(editingState) * 100);

  const enabledFront = front.filter((item) => item.isEnabled);
  const enabledBack = back.filter((item) => item.isEnabled);
  const lastExport = exports.find((job) => job.status === "completed");

  const nextAction = decideNextAction({
    projectId,
    hasContent: stats.startedCount > 0,
    reviewRun: editingState.reviewRun,
    blockingOpen: findings.blocking,
    openFindings: findings.open,
    frontReady: editingState.frontMatterReady,
    backReady: editingState.backMatterReady,
    formattingReady: editingState.formattingConfigured,
    exported: editingState.exportedSuccessfully,
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to the writing studio
        </Link>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{project.selectedTitle ?? project.title}</h1>
          {project.selectedSubtitle ? (
            <p className="text-muted-foreground">{project.selectedSubtitle}</p>
          ) : null}
          <p className="text-muted-foreground mt-1 text-sm">
            {formatWordCount(stats.totalWords)} words
            {stats.targetWords ? ` of ${formatWordCount(stats.targetWords)}` : ""} ·{" "}
            {stats.chapterCount} chapters
          </p>
        </div>
        <RunChecksButton projectId={projectId} />
      </header>

      {/* Next action, stated plainly, so the page always answers "what now?" */}
      <Card className="border-primary/40 bg-primary/5">
        <CardHeader>
          <CardTitle className="text-base">Next: {nextAction.label}</CardTitle>
          <CardDescription>{nextAction.why}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild size="sm">
            <Link href={nextAction.href}>{nextAction.cta}</Link>
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={BookOpen}
          label="Chapters drafted"
          value={`${stats.draftedCount} / ${stats.chapterCount}`}
          detail={`${stats.approvedCount} approved`}
        />
        <StatCard
          icon={findings.blocking > 0 ? AlertTriangle : ListChecks}
          label="Open issues"
          value={String(findings.open)}
          detail={
            findings.blocking > 0
              ? `${findings.blocking} must be fixed before a final export`
              : "Nothing blocking"
          }
          tone={findings.blocking > 0 ? "warning" : "normal"}
        />
        <StatCard
          icon={ScrollText}
          label="Front & back matter"
          value={`${enabledFront.length} + ${enabledBack.length}`}
          detail={editingState.frontMatterReady ? "Essentials in place" : "Needs attention"}
          tone={editingState.frontMatterReady ? "normal" : "warning"}
        />
        <StatCard
          icon={FileDown}
          label="Last export"
          value={lastExport ? lastExport.exportType.toUpperCase() : "None"}
          detail={
            lastExport
              ? `${lastExport.exportMode} · ${lastExport.createdAt.toLocaleDateString()}`
              : "Not exported yet"
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Editing and formatting</CardTitle>
          <CardDescription>
            This stage is worth 10 of your project&apos;s 100 points.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={editingPercent} aria-label="Editing progress" />
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            <Step done={editingState.reviewRun} label="Manuscript checked" />
            <Step done={editingState.findingsReviewed} label="Every issue looked at" />
            <Step done={editingState.blockingResolved} label="Blocking issues resolved" />
            <Step done={editingState.frontMatterReady} label="Front matter complete" />
            <Step done={editingState.backMatterReady} label="Back matter added" />
            <Step done={editingState.formattingConfigured} label="Formatting configured" />
            <Step done={editingState.previewed} label="Preview reviewed" />
            <Step done={editingState.exportedSuccessfully} label="Export generated" />
          </ul>
        </CardContent>
      </Card>

      <AiReviewPanel projectId={projectId} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Chapters</CardTitle>
          <CardDescription>Open any chapter to keep working on it.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {chapters.length === 0 ? (
            <p className="text-muted-foreground text-sm">No chapters yet.</p>
          ) : (
            chapters.map((chapter) => (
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
                </span>
                <Badge variant={chapter.status === "approved" ? "default" : "secondary"}>
                  {chapter.status.replace("-", " ")}
                </Badge>
              </Link>
            ))
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Work on the manuscript</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <LinkButton href={`/dashboard/projects/${projectId}/manuscript/findings`}>
              <ListChecks className="mr-2 h-4 w-4" />
              Issues ({findings.open})
            </LinkButton>
            <LinkButton href={`/dashboard/projects/${projectId}/manuscript/edit`}>
              Find &amp; replace
            </LinkButton>
            <LinkButton href={`/dashboard/projects/${projectId}/manuscript/front-matter`}>
              Front matter
            </LinkButton>
            <LinkButton href={`/dashboard/projects/${projectId}/manuscript/back-matter`}>
              Back matter
            </LinkButton>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Format and export</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <LinkButton href={`/dashboard/projects/${projectId}/manuscript/formatting`}>
              <Palette className="mr-2 h-4 w-4" />
              Formatting
            </LinkButton>
            <LinkButton href={`/dashboard/projects/${projectId}/manuscript/preview`}>
              Preview
            </LinkButton>
            <LinkButton href={`/dashboard/projects/${projectId}/exports/new`}>
              <FileDown className="mr-2 h-4 w-4" />
              New export
            </LinkButton>
            <LinkButton href={`/dashboard/projects/${projectId}/exports`}>
              Export history
            </LinkButton>
          </CardContent>
        </Card>
      </div>

      {runs.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent checks</CardTitle>
            <CardDescription>
              What each run actually covered, so a batched review never overstates itself.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {runs.map((run) => (
                <li
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <span className="font-medium">{run.reviewType.replace(/-/g, " ")}</span>
                  <span className="text-muted-foreground">
                    {run.chapterScope?.length ?? 0} chapters · {run.findingCount} findings
                    {run.batchCount > 1 ? ` · ${run.batchCount} passes` : ""}
                  </span>
                  <Badge variant={run.status === "completed" ? "secondary" : "outline"}>
                    {run.status}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function LinkButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function Step({ done, label }: { done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      {/* Shape as well as colour, so the state does not depend on seeing hue. */}
      {done ? (
        <Check
          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden
        />
      ) : (
        <span
          aria-hidden
          className="border-muted-foreground/40 h-4 w-4 shrink-0 rounded-full border"
        />
      )}
      <span className={done ? "" : "text-muted-foreground"}>{label}</span>
      <span className="sr-only">{done ? " — done" : " — not done yet"}</span>
    </li>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
  tone = "normal",
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  detail: string;
  tone?: "normal" | "warning";
}) {
  return (
    <Card className={tone === "warning" ? "border-amber-300 dark:border-amber-900" : undefined}>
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

/**
 * The single most useful thing to do next.
 *
 * Ordered by what actually blocks progress, so an author is never told to
 * pick fonts while a chapter is still empty.
 */
function decideNextAction(input: {
  projectId: string;
  hasContent: boolean;
  reviewRun: boolean;
  blockingOpen: number;
  openFindings: number;
  frontReady: boolean;
  backReady: boolean;
  formattingReady: boolean;
  exported: boolean;
}): { label: string; why: string; href: string; cta: string } {
  const base = `/dashboard/projects/${input.projectId}`;

  if (!input.hasContent) {
    return {
      label: "finish writing",
      why: "None of your chapters have content yet. Review works on what you have written.",
      href: `${base}/manuscript`,
      cta: "Open the writing studio",
    };
  }
  if (!input.reviewRun) {
    return {
      label: "check your manuscript",
      why: "Run the checks to find placeholders, duplicates, and structural gaps. This is instant and free.",
      href: `${base}/manuscript/review`,
      cta: "Run checks",
    };
  }
  if (input.blockingOpen > 0) {
    return {
      label: "resolve blocking issues",
      why: `${input.blockingOpen} issue${input.blockingOpen === 1 ? "" : "s"} would appear in the published book, such as an unresolved placeholder.`,
      href: `${base}/manuscript/findings`,
      cta: "Review issues",
    };
  }
  if (!input.frontReady) {
    return {
      label: "add your front matter",
      why: "A title page and copyright page are expected in a published book.",
      href: `${base}/manuscript/front-matter`,
      cta: "Set up front matter",
    };
  }
  if (!input.backReady) {
    return {
      label: "add your back matter",
      why: "An author bio and a next step give readers somewhere to go.",
      href: `${base}/manuscript/back-matter`,
      cta: "Set up back matter",
    };
  }
  if (!input.formattingReady) {
    return {
      label: "choose your formatting",
      why: "Pick a preset for an ebook or a print interior — they have different requirements.",
      href: `${base}/manuscript/formatting`,
      cta: "Configure formatting",
    };
  }
  if (!input.exported) {
    return {
      label: "generate an export",
      why: "Produce a DOCX or PDF and check it reads the way you expect.",
      href: `${base}/exports/new`,
      cta: "Create an export",
    };
  }
  if (input.openFindings > 0) {
    return {
      label: "work through the remaining notes",
      why: `${input.openFindings} suggestion${input.openFindings === 1 ? "" : "s"} left to consider. None of them block publishing.`,
      href: `${base}/manuscript/findings`,
      cta: "Review issues",
    };
  }
  return {
    label: "prepare for publishing",
    why: "Your manuscript is written, reviewed, formatted, and exported.",
    href: `${base}`,
    cta: "Back to the project",
  };
}
