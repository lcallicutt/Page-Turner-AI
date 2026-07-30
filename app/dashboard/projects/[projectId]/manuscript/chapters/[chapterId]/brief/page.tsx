import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import {
  findChapterWithContext,
  listChapterSourceIds,
  listProjectSources,
} from "@/lib/db/manuscript";
import { ChapterBriefForm } from "@/components/manuscript/chapter-brief-form";
import { ChapterSourcePicker } from "@/components/manuscript/chapter-source-picker";

export const metadata: Metadata = {
  title: "Chapter Brief",
};

export default async function ChapterBriefPage({
  params,
}: {
  params: Promise<{ projectId: string; chapterId: string }>;
}) {
  await requireAuth();
  const { projectId, chapterId } = await params;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const loaded = await findChapterWithContext(chapterId, userId);
  if (!loaded || loaded.chapter.projectId !== projectId) notFound();

  // Sources offered are this project's only — the read is scoped by
  // project and owner, so another book's material is never even listed.
  const [sources, linkedIds] = await Promise.all([
    listProjectSources(projectId, userId),
    listChapterSourceIds(chapterId, userId),
  ]);

  const { chapter, brief } = loaded;

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <nav className="text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to the chapter
        </Link>
      </nav>

      <header>
        <h1 className="text-2xl font-semibold">Brief — {chapter.title}</h1>
        <p className="mt-1 text-muted-foreground">
          Tell the AI what this chapter is for. A brief is the single biggest difference
          between a generic draft and one that sounds like your book.
        </p>
      </header>

      <ChapterBriefForm
        chapterId={chapterId}
        initial={{
          purpose: brief?.purpose ?? "",
          keyPointsText: (brief?.keyPoints ?? []).join("\n"),
          readerOutcome: brief?.readerOutcome ?? "",
          mustIncludeText: (brief?.mustInclude ?? []).join("\n"),
          mustAvoidText: (brief?.mustAvoid ?? []).join("\n"),
          openingHook: brief?.openingHook ?? "",
          closingTransition: brief?.closingTransition ?? "",
          targetWordCount:
            brief?.targetWordCount === null || brief?.targetWordCount === undefined
              ? ""
              : String(brief.targetWordCount),
          toneNotes: brief?.toneNotes ?? "",
        }}
      />

      <ChapterSourcePicker
        chapterId={chapterId}
        sources={sources.map((source) => ({
          id: source.id,
          title: source.title,
          sourceType: source.sourceType,
          linked: linkedIds.has(source.id),
        }))}
        emptyHref={`/dashboard/projects/${projectId}/manuscript/sources`}
      />
    </div>
  );
}
