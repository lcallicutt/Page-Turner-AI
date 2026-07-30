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
import { assembleManuscript } from "@/lib/manuscript/assemble-manuscript";
import { defaultPresetSettings } from "@/lib/exports/format-presets";
import { formatWordCount } from "@/lib/manuscript/stats";
import {
  DocumentPreview,
  PreviewTableOfContents,
} from "@/components/review/document-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Preview" };

/** Enough to see how the book opens without rendering a whole novel. */
const PREVIEW_SECTIONS = 6;

/**
 * What the book will look like.
 *
 * The preview reads the same assembled document the DOCX and PDF
 * renderers do, so it cannot disagree with them about what the book
 * contains. It renders from typed blocks rather than stored markup, which
 * is what makes showing a manuscript on a page safe.
 */
export default async function PreviewPage({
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

  const assembled = await assembleManuscript(projectId, userId);
  if (!assembled) notFound();

  const [profile] = await getDb()
    .select()
    .from(formatProfiles)
    .where(and(eq(formatProfiles.projectId, projectId), eq(formatProfiles.userId, userId)))
    .limit(1);

  // No profile yet is not an error — it means the author has not made the
  // formatting decision, so the preview shows the default rather than
  // refusing to render.
  const settings = profile ?? defaultPresetSettings();
  const issues = assembled.issues;
  const base = `/dashboard/projects/${projectId}`;

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`${base}/manuscript/review`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to review
        </Link>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Preview</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {assembled.document.sections.length} sections ·{" "}
            {formatWordCount(assembled.document.wordCount)} words ·{" "}
            {profile ? profile.profileName : "Default formatting"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href={`${base}/manuscript/formatting`}>Change formatting</Link>
          </Button>
          <Button asChild>
            <Link href={`${base}/exports/new`}>Export</Link>
          </Button>
        </div>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">This is an approximation</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          A browser is not a typesetting engine. Order, headings, and what is included are
          exactly what you will get; line breaks, page breaks, and page counts will differ
          in the exported file. Generate a DOCX or PDF to see the real thing.
        </CardContent>
      </Card>

      {issues.length > 0 ? (
        <Card className="border-amber-300 dark:border-amber-900">
          <CardHeader>
            <CardTitle className="text-base">Worth checking first</CardTitle>
            <CardDescription>
              Found while assembling the book from your chapters.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {issues.map((issue, index) => (
                <li key={index} className="flex items-start gap-2">
                  <Badge
                    variant={issue.severity === "blocking" ? "destructive" : "secondary"}
                    className="shrink-0"
                  >
                    {issue.severity}
                  </Badge>
                  <span>{issue.message}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {settings.includeTableOfContents ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contents</CardTitle>
            <CardDescription>
              Page numbers are added when a paged export is generated.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PreviewTableOfContents document={assembled.document} />
          </CardContent>
        </Card>
      ) : null}

      <DocumentPreview
        document={assembled.document}
        maxSections={PREVIEW_SECTIONS}
        style={{
          bodyFontFamily: settings.bodyFontFamily ?? "serif-default",
          headingFontFamily: settings.headingFontFamily ?? "sans-default",
          bodyFontSize: settings.bodyFontSize ?? 11,
          lineHeight: settings.lineHeight ?? 1.45,
          paragraphSpacing: settings.paragraphSpacing ?? 4,
          paragraphIndent: settings.paragraphIndent ?? 18,
          chapterTitleAlignment: settings.chapterTitleAlignment ?? "left",
          chapterStartStyle: settings.chapterStartStyle ?? "new-page",
          pageWidth: settings.pageWidth ?? null,
          pageHeight: settings.pageHeight ?? null,
          topMargin: settings.topMargin ?? 54,
          bottomMargin: settings.bottomMargin ?? 54,
          insideMargin: settings.insideMargin ?? 72,
          outsideMargin: settings.outsideMargin ?? 54,
          includeTableOfContents: settings.includeTableOfContents ?? true,
          includeHyperlinks: settings.includeHyperlinks ?? true,
        }}
      />
    </div>
  );
}
