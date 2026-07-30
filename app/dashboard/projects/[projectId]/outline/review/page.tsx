import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { findCurrentOutline, listOutlineVersions } from "@/lib/db/ai";
import {
  ApproveOutlineButton,
  RestoreVersionButton,
} from "@/components/ai/outline-review-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = {
  title: "Review Outline",
};

const SOURCE_LABELS: Record<string, string> = {
  generated: "AI generated",
  edited: "Manually edited",
  restored: "Restored",
};

export default async function OutlineReviewPage({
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

  const [current, versions] = await Promise.all([
    findCurrentOutline(projectId, userId),
    listOutlineVersions(projectId, userId),
  ]);

  const totalWords = current?.chapters.reduce(
    (sum, chapter) => sum + (chapter.estimatedWordCount ?? 0),
    0,
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div>
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/dashboard/projects/${projectId}/outline`}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to editor
            </Link>
          </Button>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Review your outline</h1>
        <p className="text-muted-foreground max-w-prose">
          Read the outline top to bottom as your reader would. Approving locks in this structure
          as the plan for the writing phase — you can still change it later, which simply moves
          it back to draft.
        </p>
      </div>

      {!current ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-muted-foreground">
              No outline yet.{" "}
              <Link
                href={`/dashboard/projects/${projectId}/outline`}
                className="text-foreground underline underline-offset-4"
              >
                Generate one in the Outline Builder
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle asChild>
                  <h2 className="text-lg">{project.selectedTitle ?? project.title}</h2>
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">Version {current.outline.version}</Badge>
                  {project.outlineStatus === "approved" ? (
                    <Badge>Approved</Badge>
                  ) : (
                    <Badge variant="secondary">Draft</Badge>
                  )}
                </div>
              </div>
              {project.selectedSubtitle && (
                <CardDescription>{project.selectedSubtitle}</CardDescription>
              )}
            </CardHeader>
            <CardContent className="flex flex-col gap-5 text-sm">
              <div>
                <h3 className="font-semibold">Introduction</h3>
                {current.outline.introductionHook && (
                  <p className="text-muted-foreground mt-1 italic">
                    {current.outline.introductionHook}
                  </p>
                )}
                {current.outline.introductionSummary && (
                  <p className="text-muted-foreground mt-1">
                    {current.outline.introductionSummary}
                  </p>
                )}
              </div>

              <Separator />

              <ol className="flex flex-col gap-4">
                {current.chapters.map((chapter, index) => (
                  <li key={chapter.id}>
                    <h3 className="font-semibold">
                      Chapter {index + 1}: {chapter.title}
                    </h3>
                    {chapter.summary && (
                      <p className="text-muted-foreground mt-1">{chapter.summary}</p>
                    )}
                    {chapter.keyPoints && chapter.keyPoints.length > 0 && (
                      <ul className="text-muted-foreground mt-2 list-disc pl-5">
                        {chapter.keyPoints.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    )}
                    {chapter.sections && chapter.sections.length > 0 && (
                      <ul className="text-muted-foreground mt-2 flex flex-col gap-1 pl-5">
                        {chapter.sections.map((section) => (
                          <li key={section.title}>
                            <span className="text-foreground">{section.title}</span>
                            {section.summary && <> — {section.summary}</>}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-muted-foreground mt-2 text-xs">
                      {chapter.readerOutcome && <>Outcome: {chapter.readerOutcome} · </>}
                      {chapter.estimatedWordCount !== null &&
                        `≈${chapter.estimatedWordCount.toLocaleString()} words`}
                    </p>
                  </li>
                ))}
              </ol>

              <Separator />

              <div>
                <h3 className="font-semibold">Conclusion</h3>
                {current.outline.conclusionSummary && (
                  <p className="text-muted-foreground mt-1">
                    {current.outline.conclusionSummary}
                  </p>
                )}
                {current.outline.conclusionCallToAction && (
                  <p className="text-muted-foreground mt-1">
                    Call to action: {current.outline.conclusionCallToAction}
                  </p>
                )}
              </div>

              {totalWords !== undefined && totalWords > 0 && (
                <p className="text-muted-foreground text-xs">
                  Estimated total: ≈{totalWords.toLocaleString()} words across{" "}
                  {current.chapters.length} chapters
                </p>
              )}
            </CardContent>
          </Card>

          <ApproveOutlineButton
            projectId={projectId}
            alreadyApproved={project.outlineStatus === "approved"}
          />

          {project.outlineStatus === "approved" ? (
            <Card>
              <CardHeader>
                <CardTitle asChild>
                  <h2 className="text-lg">Next: write the chapters</h2>
                </CardTitle>
                <CardDescription>
                  Your outline is approved, so the writing studio can set up a chapter for each
                  one. Nothing here changes — the outline stays exactly as you left it.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild>
                  <Link href={`/dashboard/projects/${projectId}/manuscript`}>
                    Open the Chapter Writing Studio
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle asChild>
                <h2 className="text-lg">Version history</h2>
              </CardTitle>
              <CardDescription>
                Every generation, edit session, and restore is kept. Restoring copies an older
                version forward — nothing is ever deleted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2">
                {versions.map((version) => (
                  <li
                    key={version.id}
                    className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">v{version.version}</span>
                      <Badge variant="secondary">
                        {SOURCE_LABELS[version.source] ?? version.source}
                        {version.restoredFromVersion !== null &&
                          ` from v${version.restoredFromVersion}`}
                      </Badge>
                      {version.isCurrent && <Badge variant="outline">Current</Badge>}
                      <span className="text-muted-foreground text-xs">
                        {version.createdAt.toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                    {!version.isCurrent && (
                      <RestoreVersionButton projectId={projectId} version={version.version} />
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
