import type { ChapterSummary } from "@/lib/db/manuscript";

/**
 * Manuscript statistics.
 *
 * One module owns the arithmetic behind every number the author sees about
 * their book's size and completeness, so the dashboard, the chapter list,
 * and the progress bar cannot disagree. The inputs are stored word counts,
 * which are themselves only ever written by server code that recomputed
 * them from the chapter body — a browser's opinion never enters here.
 */

/** A chapter counts as written once it is drafted, reviewed, or approved. */
const DRAFTED_STATUSES = new Set(["drafted", "in-review", "approved"]);

export interface ManuscriptStats {
  chapterCount: number;
  /** Chapters with a body the author has finished drafting. */
  draftedCount: number;
  approvedCount: number;
  /** Chapters with any text at all, including ones still in progress. */
  startedCount: number;
  totalWords: number;
  targetWords: number | null;
  /** 0–1, how much of the target word count exists. Null without a target. */
  wordProgress: number | null;
  /** 0–1, share of chapters approved. */
  approvalProgress: number;
  /** 0–1, share of chapters drafted. */
  draftProgress: number;
}

type ChapterLike = Pick<ChapterSummary, "wordCount" | "status">;

export function calculateManuscriptStats(
  chapters: ChapterLike[],
  targetWordCount: number | null | undefined,
): ManuscriptStats {
  const chapterCount = chapters.length;
  const totalWords = chapters.reduce((sum, chapter) => sum + (chapter.wordCount || 0), 0);
  const draftedCount = chapters.filter((c) => DRAFTED_STATUSES.has(c.status)).length;
  const approvedCount = chapters.filter((c) => c.status === "approved").length;
  const startedCount = chapters.filter((c) => (c.wordCount || 0) > 0).length;

  const target =
    typeof targetWordCount === "number" && targetWordCount > 0 ? targetWordCount : null;

  return {
    chapterCount,
    draftedCount,
    approvedCount,
    startedCount,
    totalWords,
    targetWords: target,
    wordProgress: target === null ? null : Math.min(totalWords / target, 1),
    approvalProgress: chapterCount === 0 ? 0 : approvedCount / chapterCount,
    draftProgress: chapterCount === 0 ? 0 : draftedCount / chapterCount,
  };
}

/**
 * How far chapter writing has come, 0–1.
 *
 * Drafting a chapter is most of the work and approving it is the rest, so
 * a drafted-but-unapproved chapter earns most of its share rather than
 * nothing. Without that, an author who has drafted their whole book would
 * watch the bar sit at zero until they started approving — which misreports
 * real progress badly enough to be discouraging.
 */
export const DRAFT_SHARE_OF_CHAPTER = 0.7;
export const APPROVAL_SHARE_OF_CHAPTER = 0.3;

export function calculateWritingCompletion(stats: ManuscriptStats): number {
  if (stats.chapterCount === 0) return 0;
  return Math.min(
    stats.draftProgress * DRAFT_SHARE_OF_CHAPTER +
      stats.approvalProgress * APPROVAL_SHARE_OF_CHAPTER,
    1,
  );
}

/** Format a word count for display: 1234 → "1,234". */
export function formatWordCount(count: number): string {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(count)));
}
