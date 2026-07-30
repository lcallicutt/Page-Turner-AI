import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import {
  findChapterVersion,
  findOwnedChapter,
  listChapterVersionSummaries,
} from "@/lib/db/manuscript";
import { VersionHistory } from "@/components/manuscript/version-history";
import { VersionCompare } from "@/components/manuscript/version-compare";

export const metadata: Metadata = {
  title: "Chapter History",
};

/**
 * Version history, with an optional side-by-side comparison.
 *
 * Both versions in a comparison are fetched with the owner in the WHERE
 * clause, so a crafted `?left=` cannot pull text out of another author's
 * chapter — the version number is scoped to this chapter, and this chapter
 * is scoped to this user.
 */
export default async function ChapterVersionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; chapterId: string }>;
  searchParams: Promise<{ left?: string; right?: string }>;
}) {
  await requireAuth();
  const { projectId, chapterId } = await params;
  const { left, right } = await searchParams;

  const userId = await getCurrentUserId();
  if (!userId) notFound();

  const chapter = await findOwnedChapter(chapterId, userId);
  if (!chapter || chapter.projectId !== projectId) notFound();

  const versions = await listChapterVersionSummaries(chapterId, userId);

  const leftVersion = parseVersion(left);
  const rightVersion = parseVersion(right);
  const comparison =
    leftVersion !== null && rightVersion !== null
      ? await Promise.all([
          findChapterVersion(chapterId, userId, leftVersion),
          findChapterVersion(chapterId, userId, rightVersion),
        ])
      : null;

  return (
    <div className="mx-auto max-w-5xl space-y-5 py-8">
      <nav className="text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to the chapter
        </Link>
      </nav>

      <header>
        <h1 className="text-2xl font-semibold">History — {chapter.title}</h1>
        <p className="mt-1 text-muted-foreground">
          Every draft, edit, and applied suggestion is kept. Restoring adds a new version rather
          than deleting anything, so you can always undo an undo.
        </p>
      </header>

      {comparison && comparison[0] && comparison[1] ? (
        <VersionCompare
          left={{
            version: comparison[0].version,
            title: comparison[0].title,
            content: comparison[0].content,
            wordCount: comparison[0].wordCount,
          }}
          right={{
            version: comparison[1].version,
            title: comparison[1].title,
            content: comparison[1].content,
            wordCount: comparison[1].wordCount,
          }}
          backHref={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}/versions`}
        />
      ) : null}

      <VersionHistory
        chapterId={chapterId}
        currentVersion={chapter.currentVersion}
        isApproved={chapter.status === "approved"}
        versions={versions.map((version) => ({
          version: version.version,
          source: version.source,
          restoredFromVersion: version.restoredFromVersion,
          title: version.title,
          wordCount: version.wordCount,
          createdAt: version.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}

/** Only a positive integer is a version; anything else is simply ignored. */
function parseVersion(raw: string | undefined): number | null {
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}
