import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, History, ListChecks } from "lucide-react";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findChapterWithContext, listChapterSources } from "@/lib/db/manuscript";
import { ChapterWorkspace } from "@/components/manuscript/chapter-workspace";
import { SectionList } from "@/components/manuscript/section-list";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Write Chapter",
};

export default async function ChapterPage({
  params,
}: {
  params: Promise<{ projectId: string; chapterId: string }>;
}) {
  await requireAuth();
  const { projectId, chapterId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  // The chapter is resolved by its own id, scoped to the caller. The
  // projectId in the URL is checked against the chapter's real project
  // rather than trusted — otherwise a caller could pair their own project
  // id with someone else's chapter id and read it.
  const loaded = await findChapterWithContext(chapterId, userId);
  if (!loaded || loaded.chapter.projectId !== projectId) notFound();

  const sources = await listChapterSources(chapterId, userId);
  const { chapter, brief, sections } = loaded;

  return (
    <div className="mx-auto max-w-4xl space-y-5 py-8">
      <nav className="flex flex-wrap items-center gap-2 text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← All chapters
        </Link>
        <span className="ml-auto flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}/brief`}
            >
              <ClipboardList className="mr-2 h-4 w-4" />
              Brief
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}/versions`}
            >
              <History className="mr-2 h-4 w-4" />
              History
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}/review`}
            >
              <ListChecks className="mr-2 h-4 w-4" />
              Review
            </Link>
          </Button>
        </span>
      </nav>

      <ChapterWorkspace
        chapterId={chapter.id}
        projectId={projectId}
        chapterNumber={chapter.chapterNumber}
        initialTitle={chapter.title}
        initialContent={chapter.content}
        initialWordCount={chapter.wordCount}
        initialVersion={chapter.currentVersion}
        targetWordCount={chapter.targetWordCount}
        isApproved={chapter.status === "approved"}
      />

      <SectionList
        chapterId={chapter.id}
        sections={sections.map((section) => ({
          id: section.id,
          title: section.title,
          summary: section.summary,
          wordCount: section.wordCount,
          status: section.status,
        }))}
        disabled={chapter.status === "approved"}
      />

      {brief === null ? (
        <p className="text-muted-foreground text-sm">
          No brief yet.{" "}
          <Link
            href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}/brief`}
            className="underline underline-offset-4"
          >
            Write one
          </Link>{" "}
          to tell the AI what this chapter is for — it makes a real difference to the draft.
        </p>
      ) : null}

      {sources.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No sources attached. Adding your own notes, stories, and data from the{" "}
          <Link
            href={`/dashboard/projects/${projectId}/manuscript/sources`}
            className="underline underline-offset-4"
          >
            source library
          </Link>{" "}
          keeps the writing grounded in material only you have.
        </p>
      ) : null}
    </div>
  );
}
