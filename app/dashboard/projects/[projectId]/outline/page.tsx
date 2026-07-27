import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardCheck, History } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findCurrentOutline } from "@/lib/db/ai";
import { getUsageSummary } from "@/lib/ai/usage-service";
import { GenerateButton } from "@/components/ai/generate-button";
import { OutlineEditor, type OutlineEditorInitial } from "@/components/ai/outline-editor";
import { UsageSummaryCard } from "@/components/ai/usage-summary-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Outline Builder",
};

export default async function OutlinePage({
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

  const [current, usage] = await Promise.all([
    findCurrentOutline(projectId, userId),
    getUsageSummary(userId),
  ]);

  const initial: OutlineEditorInitial | null = current
    ? {
        introductionSummary: current.outline.introductionSummary ?? "",
        introductionHook: current.outline.introductionHook ?? "",
        conclusionSummary: current.outline.conclusionSummary ?? "",
        conclusionCallToAction: current.outline.conclusionCallToAction ?? "",
        chapters: current.chapters.map((chapter) => ({
          title: chapter.title,
          summary: chapter.summary ?? "",
          keyPointsText: (chapter.keyPoints ?? []).join("\n"),
          readerOutcome: chapter.readerOutcome ?? "",
          estimatedWordCount:
            chapter.estimatedWordCount === null ? "" : String(chapter.estimatedWordCount),
          sections: chapter.sections ?? [],
        })),
      }
    : null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Outline Builder</h1>
          <div className="flex flex-wrap items-center gap-2">
            {current && <Badge variant="outline">Version {current.outline.version}</Badge>}
            {project.outlineStatus === "approved" ? (
              <Badge>Approved</Badge>
            ) : current ? (
              <Badge variant="secondary">Draft</Badge>
            ) : null}
          </div>
          <p className="text-muted-foreground max-w-prose">
            Build the chapter-by-chapter skeleton of{" "}
            <span className="text-foreground font-medium">
              {project.selectedTitle ?? project.title}
            </span>
            . Generate a first draft from your plan, then edit freely — every generation and
            restore point is kept in version history.
          </p>
        </div>
        {current && (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/dashboard/projects/${projectId}/outline/review`}>
              <ClipboardCheck className="size-4" aria-hidden="true" />
              Review &amp; approve
            </Link>
          </Button>
        )}
      </div>

      <UsageSummaryCard usage={usage} />

      {!current ? (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Generate your first outline</h2>
            </CardTitle>
            <CardDescription>
              The AI builds on your planning answers — including any chapters you sketched in
              the Chapter Planner — and proposes an introduction, chapter sequence, and
              conclusion you can edit from there.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GenerateButton
              endpoint={`/api/projects/${projectId}/ai/outline`}
              label="Generate outline"
              disabled={usage.remaining === 0}
              disabledReason="You've used this month's AI generations. Your allowance resets at the start of next month."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <OutlineEditor
            key={current.outline.id}
            projectId={projectId}
            outlineId={current.outline.id}
            initial={initial!}
            canRegenerate={usage.remaining > 0}
          />

          <Card>
            <CardHeader>
              <CardTitle asChild>
                <h2 className="text-lg">Start over with a fresh outline</h2>
              </CardTitle>
              <CardDescription>
                Generates a brand-new outline as the next version. Your current outline stays in{" "}
                <Link
                  href={`/dashboard/projects/${projectId}/outline/review`}
                  className="underline underline-offset-4"
                >
                  <History className="inline size-3.5" aria-hidden="true" /> version history
                </Link>{" "}
                and can be restored any time.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <GenerateButton
                endpoint={`/api/projects/${projectId}/ai/outline`}
                label="Generate new outline"
                variant="outline"
                disabled={usage.remaining === 0}
                disabledReason="You've used this month's AI generations. Your allowance resets at the start of next month."
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
