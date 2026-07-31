import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { formatProfiles } from "@/db/schema";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { FORMAT_PRESETS } from "@/lib/exports/format-presets";
import { FormattingPanel } from "@/components/review/formatting-panel";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Formatting" };

/**
 * Typography and layout for the whole book.
 *
 * One profile per project. The choice that matters most — ebook or print
 * — is made by picking a preset, and everything downstream (margins, page
 * numbers, chapter breaks) follows from it.
 */
export default async function FormattingPage({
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
  if (!manuscript) notFound();

  const [profile] = await getDb()
    .select()
    .from(formatProfiles)
    .where(and(eq(formatProfiles.projectId, projectId), eq(formatProfiles.userId, userId)))
    .limit(1);

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript/review`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to review
        </Link>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Formatting</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            How your book looks when it becomes a file.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${projectId}/manuscript/preview`}>
            See a preview
          </Link>
        </Button>
      </header>

      <FormattingPanel
        projectId={projectId}
        presets={FORMAT_PRESETS.map((preset) => ({
          key: preset.key,
          name: preset.name,
          description: preset.description,
          intendedFor: preset.intendedFor,
        }))}
        profile={
          profile
            ? {
                profileName: profile.profileName,
                presetKey: profile.presetKey,
                trimSize: profile.trimSize,
                pageWidth: profile.pageWidth,
                pageHeight: profile.pageHeight,
                topMargin: profile.topMargin,
                bottomMargin: profile.bottomMargin,
                insideMargin: profile.insideMargin,
                outsideMargin: profile.outsideMargin,
                bodyFontFamily: profile.bodyFontFamily,
                headingFontFamily: profile.headingFontFamily,
                bodyFontSize: profile.bodyFontSize,
                lineHeight: profile.lineHeight,
                paragraphSpacing: profile.paragraphSpacing,
                paragraphIndent: profile.paragraphIndent,
                chapterStartStyle: profile.chapterStartStyle,
                chapterTitleAlignment: profile.chapterTitleAlignment,
                pageNumberPosition: profile.pageNumberPosition,
                pageNumberStart: profile.pageNumberStart,
                headerStyle: profile.headerStyle,
                widowOrphanControl: profile.widowOrphanControl,
                includeRunningHeaders: profile.includeRunningHeaders,
                includeTableOfContents: profile.includeTableOfContents,
                includeHyperlinks: profile.includeHyperlinks,
              }
            : null
        }
      />
    </div>
  );
}
