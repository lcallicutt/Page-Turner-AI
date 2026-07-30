import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAuth } from "@/lib/auth/require-user";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findChapterWithContext, listChapterSources } from "@/lib/db/manuscript";
import { countWords, richTextToPlainText } from "@/lib/manuscript/rich-text";
import { findAuthorPlaceholders, formatWordCount, readingTime } from "@/lib/manuscript/review";
import { ChapterReviewActions } from "@/components/manuscript/chapter-review-actions";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Review Chapter",
};

export default async function ChapterReviewPage({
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

  const sources = await listChapterSources(chapterId, userId);
  const { chapter, brief } = loaded;

  const plain = richTextToPlainText(chapter.content);
  // Recomputed here rather than read off the row, so the review page shows
  // the same definition of "a word" as everything else.
  const wordCount = countWords(chapter.content);

  // Placeholders the AI left rather than inventing the author's material.
  // Surfacing them on the review page is the point: approving a chapter
  // that still says [AUTHOR: add your client story] would ship a gap.
  const placeholders = findAuthorPlaceholders(plain);

  const target = chapter.targetWordCount;
  const checks = [
    {
      label: "Has content",
      passed: wordCount > 0,
      detail: `${formatWordCount(wordCount)} words`,
    },
    {
      label: "Meets its length target",
      passed: target === null || wordCount >= target * 0.8,
      detail:
        target === null
          ? "No target set for this chapter"
          : `${formatWordCount(wordCount)} of ${formatWordCount(target)}`,
    },
    {
      label: "No unfilled placeholders",
      passed: placeholders.length === 0,
      detail:
        placeholders.length === 0
          ? "Nothing left for you to fill in"
          : `${placeholders.length} place${placeholders.length === 1 ? "" : "s"} need your material`,
    },
    {
      label: "Grounded in your own sources",
      passed: sources.length > 0,
      detail:
        sources.length > 0
          ? `${sources.length} source${sources.length === 1 ? "" : "s"} attached`
          : "No sources attached — optional, but your material makes a book yours",
    },
    {
      label: "Has a brief",
      passed: brief !== null,
      detail: brief ? "You told the AI what this chapter is for" : "No brief written",
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-5 py-8">
      <nav className="text-sm">
        <Link
          href={`/dashboard/projects/${projectId}/manuscript/chapters/${chapterId}`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← Back to the chapter
        </Link>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Review — {chapter.title}</h1>
          <p className="text-muted-foreground mt-1">
            {formatWordCount(wordCount)} words · about {readingTime(wordCount)} to read
          </p>
        </div>
        <Badge variant={chapter.status === "approved" ? "default" : "secondary"}>
          {chapter.status === "approved" ? "Approved" : "Not approved"}
        </Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Before you approve</CardTitle>
          <CardDescription>
            These are prompts, not gates — you can approve regardless. The only hard rule is
            that a chapter needs some content.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {checks.map((check) => (
              <li key={check.label} className="flex items-start gap-3 text-sm">
                <span
                  aria-hidden
                  className={
                    check.passed
                      ? "mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                      : "mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500"
                  }
                />
                <span className="min-w-0">
                  <span className="font-medium">{check.label}</span>
                  <span className="sr-only">
                    {check.passed ? " — passed" : " — needs attention"}
                  </span>
                  <span className="text-muted-foreground block">{check.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {placeholders.length > 0 ? (
        <Card className="border-amber-300 dark:border-amber-900">
          <CardHeader>
            <CardTitle className="text-base">Your material is still needed</CardTitle>
            <CardDescription>
              The AI left these rather than inventing something and putting it in your voice.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {placeholders.map((placeholder, index) => (
                <li key={index}>{placeholder}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Read it through</CardTitle>
        </CardHeader>
        <CardContent>
          {chapter.content ? (
            <div
              className="prose-chapter"
              // Stored content: sanitized into the seven-tag subset by the
              // server on every write path, including AI output.
              dangerouslySetInnerHTML={{ __html: chapter.content }}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              This chapter has not been written yet.
            </p>
          )}
        </CardContent>
      </Card>

      <ChapterReviewActions
        chapterId={chapterId}
        projectId={projectId}
        isApproved={chapter.status === "approved"}
        canApprove={wordCount > 0}
      />
    </div>
  );
}
