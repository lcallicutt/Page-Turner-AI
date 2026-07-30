import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { manuscriptChapters } from "@/db/schema";
import { writeChapterContent } from "./service";
import { richTextToPlainText } from "./rich-text";

/**
 * Global find and replace.
 *
 * The riskiest write in the whole product: one confirmation can change
 * every chapter of a book. The design is therefore built around a single
 * rule — **the author sees exactly what will change before anything
 * does.**
 *
 * Concretely:
 *
 * - `previewReplacement` is pure. It touches nothing and returns every
 *   occurrence with surrounding context, grouped by chapter.
 * - `applyReplacement` takes the chapter ids the author confirmed, not a
 *   scope description. If the manuscript changed between preview and
 *   apply, the counts differ and the author is told rather than having a
 *   stale plan executed.
 * - Every changed chapter is written through `writeChapterContent`, so
 *   each one gets a version snapshot. A regretted replacement is undoable
 *   chapter by chapter.
 * - Approved chapters return to draft when changed, because an approval
 *   describes text that no longer exists.
 *
 * Plain string matching only. Regex is not offered by default: an author
 * who types `.` meaning a full stop and silently matches every character
 * would be a catastrophe, and the feature is not worth that risk.
 */

export interface ReplacementOptions {
  search: string;
  replacement: string;
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface OccurrenceContext {
  /** Text immediately before the match. */
  before: string;
  match: string;
  after: string;
}

export interface ChapterMatches {
  chapterId: string;
  chapterNumber: number;
  title: string;
  count: number;
  /** First few occurrences, for the preview. Never all of them. */
  samples: OccurrenceContext[];
  isApproved: boolean;
}

export interface ReplacementPreview {
  totalOccurrences: number;
  chapters: ChapterMatches[];
  /** Set when the search term is unusable. */
  problem: string | null;
}

const CONTEXT_CHARS = 60;
const MAX_SAMPLES_PER_CHAPTER = 3;
/** Below this, a search matches so much that a preview is meaningless. */
const MIN_SEARCH_LENGTH = 2;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMatcher(options: ReplacementOptions): RegExp {
  const escaped = escapeRegex(options.search);
  // Lookarounds rather than \b: \b does not treat a hyphen or an
  // apostrophe as a boundary the way an author expects, so "book" would
  // match inside "e-book".
  const pattern = options.wholeWord ? `(?<![\\w-])${escaped}(?![\\w-])` : escaped;
  return new RegExp(pattern, options.caseSensitive ? "g" : "gi");
}

/**
 * Find every occurrence, without changing anything.
 *
 * Searches the *plain text* of each chapter, so a match cannot land
 * inside a tag name and the counts the author sees are counts of words
 * they wrote rather than of markup.
 */
export async function previewReplacement(
  projectId: string,
  userId: string,
  options: ReplacementOptions,
): Promise<ReplacementPreview> {
  if (options.search.trim().length < MIN_SEARCH_LENGTH) {
    return {
      totalOccurrences: 0,
      chapters: [],
      problem: `Search for at least ${MIN_SEARCH_LENGTH} characters.`,
    };
  }
  if (options.search === options.replacement) {
    return { totalOccurrences: 0, chapters: [], problem: "The replacement is identical." };
  }

  const db = getDb();
  const chapters = await db
    .select()
    .from(manuscriptChapters)
    .where(
      and(eq(manuscriptChapters.projectId, projectId), eq(manuscriptChapters.userId, userId)),
    )
    .orderBy(manuscriptChapters.sortOrder);

  const results: ChapterMatches[] = [];
  let total = 0;

  for (const chapter of chapters) {
    const plain = richTextToPlainText(chapter.content);
    const matcher = buildMatcher(options);
    const samples: OccurrenceContext[] = [];
    let count = 0;
    let match: RegExpExecArray | null;

    while ((match = matcher.exec(plain)) !== null) {
      count += 1;
      if (samples.length < MAX_SAMPLES_PER_CHAPTER) {
        samples.push({
          before: plain.slice(Math.max(0, match.index - CONTEXT_CHARS), match.index),
          match: match[0],
          after: plain.slice(
            match.index + match[0].length,
            match.index + match[0].length + CONTEXT_CHARS,
          ),
        });
      }
      if (match.index === matcher.lastIndex) matcher.lastIndex += 1;
    }

    if (count === 0) continue;
    total += count;
    results.push({
      chapterId: chapter.id,
      chapterNumber: chapter.chapterNumber,
      title: chapter.title,
      count,
      samples,
      isApproved: chapter.status === "approved",
    });
  }

  return { totalOccurrences: total, chapters: results, problem: null };
}

export type ApplyOutcome =
  | { kind: "no-chapters" }
  | {
      kind: "changed";
      chaptersChanged: number;
      occurrencesReplaced: number;
      skipped: string[];
    };

/**
 * Apply a replacement to the chapters the author confirmed.
 *
 * `chapterIds` is the confirmed scope, not a description of one. The
 * author saw a preview listing exactly these chapters; passing the list
 * back means a chapter that gained a match in between is not silently
 * swept in.
 *
 * Each chapter is written individually rather than in one transaction.
 * That is deliberate: `writeChapterContent` snapshots a version per
 * chapter, and wrapping twenty of those in a single transaction would
 * hold row locks across the whole book while an author waits. A partial
 * application is also recoverable — every changed chapter has its own
 * version to restore from — whereas a lock timeout halfway through a
 * single giant transaction leaves nothing.
 */
export async function applyReplacement(
  projectId: string,
  userId: string,
  options: ReplacementOptions,
  chapterIds: string[],
): Promise<ApplyOutcome> {
  if (chapterIds.length === 0) return { kind: "no-chapters" };

  const db = getDb();
  const chapters = await db
    .select()
    .from(manuscriptChapters)
    .where(
      and(eq(manuscriptChapters.projectId, projectId), eq(manuscriptChapters.userId, userId)),
    );

  const selected = chapters.filter((chapter) => chapterIds.includes(chapter.id));
  let chaptersChanged = 0;
  let occurrencesReplaced = 0;
  const skipped: string[] = [];

  for (const chapter of selected) {
    const { content, replaced } = replaceInRichText(chapter.content, options);
    if (replaced === 0) continue;

    const outcome = await writeChapterContent({
      chapterId: chapter.id,
      userId,
      // No version token: the author confirmed a scope, and the preview
      // already showed them what was there. A stale-version rejection
      // mid-run would leave the book half-replaced with no explanation.
      expectedVersion: null,
      content,
      source: "edited",
      // An approval describes text that no longer exists, so a changed
      // chapter goes back to draft and must be re-approved.
      status: chapter.status === "approved" ? "drafted" : undefined,
      allowApproved: true,
    });

    if (outcome.kind === "saved") {
      chaptersChanged += 1;
      occurrencesReplaced += replaced;
    } else {
      skipped.push(chapter.title);
    }
  }

  return { kind: "changed", chaptersChanged, occurrencesReplaced, skipped };
}

/**
 * Replace inside rich text without touching markup.
 *
 * The content is split on tags, and only the text between them is
 * searched. Replacing across the whole HTML string would let a search for
 * "p" rewrite every paragraph tag — the kind of bug that destroys a
 * manuscript in one click.
 */
export function replaceInRichText(
  html: string,
  options: ReplacementOptions,
): { content: string; replaced: number } {
  if (!html) return { content: html, replaced: 0 };

  let replaced = 0;
  // Split into tags and text; odd indices are tags after this split.
  const parts = html.split(/(<[^>]*>)/g);
  const content = parts
    .map((part) => {
      if (part.startsWith("<") && part.endsWith(">")) return part;
      const matcher = buildMatcher(options);
      return part.replace(matcher, (match) => {
        replaced += 1;
        return preserveCase(match, options);
      });
    })
    .join("");

  return { content, replaced };
}

/**
 * Keep the shape of the original when matching case-insensitively.
 *
 * An author replacing "ebook" with "e-book" expects a sentence-initial
 * "Ebook" to become "E-book", not "e-book". Only the leading capital is
 * carried across — inferring more than that guesses wrong more often
 * than it helps.
 */
function preserveCase(match: string, options: ReplacementOptions): string {
  if (options.caseSensitive) return options.replacement;
  const firstChar = match.charAt(0);
  if (
    firstChar &&
    firstChar === firstChar.toUpperCase() &&
    firstChar !== firstChar.toLowerCase()
  ) {
    return options.replacement.charAt(0).toUpperCase() + options.replacement.slice(1);
  }
  return options.replacement;
}

/** Chapters that would return to draft, so the UI can warn first. */
export function approvedChaptersInScope(preview: ReplacementPreview): ChapterMatches[] {
  return preview.chapters.filter((chapter) => chapter.isApproved);
}
