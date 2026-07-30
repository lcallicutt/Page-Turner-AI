import type { DocumentSection } from "./document-types";
import { blocksToPlainText } from "./parse-blocks";

/**
 * How a manuscript is split across provider requests.
 *
 * The rule this exists to enforce: **never claim to have reviewed a
 * chapter that was not sent.** A "full manuscript review" that quietly
 * dropped four chapters because they did not fit is worse than one that
 * says it ran in four batches, because the author would trust it.
 *
 * Batching is by *estimated tokens*, not chapter count. Ten short
 * chapters and two long ones are very different requests, and a
 * fixed-count strategy either wastes the window or overruns it.
 */

/**
 * Rough characters-per-token for English prose. Deliberately conservative:
 * under-filling a batch costs an extra request, over-filling costs a
 * failed one.
 */
const CHARS_PER_TOKEN = 3.5;

/**
 * Token budget for the chapter content in a single review request.
 *
 * Well under any model's context window, because the window also has to
 * hold the system prompt, the style sheet, the digests of every other
 * chapter, and the response. Leaving that much headroom is what stops a
 * long book from failing its last batch.
 */
export const BATCH_CONTENT_TOKEN_BUDGET = 40_000;

/** A single chapter larger than this is truncated rather than dropped. */
export const MAX_SINGLE_CHAPTER_TOKENS = 35_000;

export interface ReviewBatch {
  sections: DocumentSection[];
  estimatedTokens: number;
  /** True when a chapter in this batch had to be truncated to fit. */
  truncated: boolean;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export function estimateSectionTokens(section: DocumentSection): number {
  return estimateTokens(blocksToPlainText(section.blocks)) + estimateTokens(section.title);
}

/**
 * Split chapters into batches that each fit the budget.
 *
 * Chapters stay in reading order and are never split across batches: a
 * review that saw the second half of a chapter without its first half
 * would produce confidently wrong findings about its opening.
 *
 * A single chapter over the budget is placed alone and marked truncated,
 * because dropping it entirely would silently shrink the review's
 * coverage — the outcome this module exists to prevent.
 */
export function planReviewBatches(
  sections: DocumentSection[],
  budget: number = BATCH_CONTENT_TOKEN_BUDGET,
): ReviewBatch[] {
  const batches: ReviewBatch[] = [];
  let current: DocumentSection[] = [];
  let currentTokens = 0;

  const flush = () => {
    if (current.length === 0) return;
    batches.push({ sections: current, estimatedTokens: currentTokens, truncated: false });
    current = [];
    currentTokens = 0;
  };

  for (const section of sections) {
    const tokens = estimateSectionTokens(section);

    if (tokens > budget) {
      flush();
      batches.push({ sections: [section], estimatedTokens: tokens, truncated: true });
      continue;
    }

    if (currentTokens + tokens > budget) flush();
    current.push(section);
    currentTokens += tokens;
  }

  flush();
  return batches;
}

/**
 * Whether a cross-chapter pass needs digests rather than full text.
 *
 * Consistency and repetition reviews are inherently about the whole book,
 * so when the book does not fit in one request they read digests of every
 * chapter instead. That is a real difference in what the review saw, and
 * the UI says so.
 */
export function needsDigestStrategy(
  sections: DocumentSection[],
  budget: number = BATCH_CONTENT_TOKEN_BUDGET,
): boolean {
  const total = sections.reduce((sum, section) => sum + estimateSectionTokens(section), 0);
  return total > budget;
}

/** Human-readable description of what a run will cover, for the UI. */
export function describeBatchPlan(batches: ReviewBatch[], totalChapters: number): string {
  if (batches.length === 0) return "Nothing to review.";
  const covered = batches.reduce((sum, batch) => sum + batch.sections.length, 0);
  const truncated = batches.filter((batch) => batch.truncated).length;

  const parts = [
    batches.length === 1
      ? `Reviewing all ${covered} chapters in one pass.`
      : `Reviewing ${covered} of ${totalChapters} chapters across ${batches.length} passes.`,
  ];
  if (truncated > 0) {
    parts.push(
      `${truncated} chapter${truncated === 1 ? " is" : "s are"} long enough that only the opening portion will be read.`,
    );
  }
  return parts.join(" ");
}
