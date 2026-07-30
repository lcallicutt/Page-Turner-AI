import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { getDb, type DbExecutor } from "@/lib/db";
import {
  backMatterItems,
  frontMatterItems,
  manuscriptChapters,
  manuscripts,
  projects,
  type BackMatterItem,
  type FrontMatterItem,
} from "@/db/schema";
import { computeManuscriptChecksum } from "./checksums";
import type {
  AssembledDocument,
  AssemblyIssue,
  AssemblyResult,
  DocumentSection,
} from "./document-types";
import { blocksToPlainText, parseBlocks } from "./parse-blocks";
import { countWords } from "./rich-text";
import {
  buildTableOfContents,
  findDuplicateTocTitles,
  DEFAULT_TOC_OPTIONS,
  type TocOptions,
} from "./table-of-contents";

/**
 * Assemble the whole manuscript into one canonical, format-neutral
 * document.
 *
 * This is the single place the book becomes a book. Preview, DOCX, and
 * PDF all consume its output and none of them re-reads the database, so
 * they cannot disagree about what the manuscript contains.
 *
 * Three properties hold:
 *
 * - **Ownership is enforced here**, not by callers. Every query carries
 *   the owner's user id, so assembling someone else's manuscript returns
 *   null rather than a document.
 * - **It never throws on bad content.** A chapter with malformed markup or
 *   no current version produces an *issue* and an empty section. A
 *   manuscript with one broken chapter should still be reviewable — that
 *   is precisely when the author most needs to see what is wrong.
 * - **No formatting decisions live here.** No fonts, no margins, no page
 *   sizes. Those belong to a format profile that a renderer applies to
 *   this structure, so changing a line height does not mean re-assembling
 *   the book.
 */

export interface AssembleOptions {
  toc?: TocOptions;
  /** Restrict to specific chapters — used by scoped review runs. */
  chapterIds?: string[];
}

export async function assembleManuscript(
  projectId: string,
  userId: string,
  options: AssembleOptions = {},
  executor?: DbExecutor,
): Promise<AssemblyResult | null> {
  const db = executor ?? getDb();

  // Ownership first, and in the WHERE clause: someone else's project is
  // indistinguishable from one that does not exist.
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);
  if (!project) return null;

  const [manuscript] = await db
    .select()
    .from(manuscripts)
    .where(and(eq(manuscripts.projectId, projectId), eq(manuscripts.userId, userId)))
    .limit(1);
  if (!manuscript) return null;

  const [chapters, front, back] = await Promise.all([
    db
      .select()
      .from(manuscriptChapters)
      .where(
        and(eq(manuscriptChapters.projectId, projectId), eq(manuscriptChapters.userId, userId)),
      )
      .orderBy(asc(manuscriptChapters.sortOrder)),
    db
      .select()
      .from(frontMatterItems)
      .where(
        and(
          eq(frontMatterItems.manuscriptId, manuscript.id),
          eq(frontMatterItems.userId, userId),
        ),
      )
      .orderBy(asc(frontMatterItems.sortOrder)),
    db
      .select()
      .from(backMatterItems)
      .where(
        and(
          eq(backMatterItems.manuscriptId, manuscript.id),
          eq(backMatterItems.userId, userId),
        ),
      )
      .orderBy(asc(backMatterItems.sortOrder)),
  ]);

  const selected = options.chapterIds
    ? chapters.filter((chapter) => options.chapterIds!.includes(chapter.id))
    : chapters;

  const issues: AssemblyIssue[] = [];
  const sections: DocumentSection[] = [];

  // --- Front matter -----------------------------------------------------
  for (const item of front) {
    if (!item.isEnabled) continue;
    sections.push(matterSection(item, "front-matter", issues));
  }

  // --- Chapters ---------------------------------------------------------
  for (const chapter of selected) {
    const id = `chapter-${chapter.sortOrder + 1}`;
    const blocks = parseBlocks(chapter.content, id);

    // `current_version` at 0 means nothing was ever written — distinct
    // from written-then-emptied, and worth reporting differently because
    // it usually means a generation failed rather than a deliberate choice.
    if (chapter.currentVersion === 0 && chapter.wordCount === 0) {
      issues.push({
        type: "missing-chapter-version",
        severity: "blocking",
        message: `Chapter ${chapter.chapterNumber} ("${chapter.title}") has never been written.`,
        sectionId: id,
        sourceId: chapter.id,
      });
    } else if (blocks.length === 0) {
      issues.push({
        type: "empty-chapter",
        severity: "blocking",
        message: `Chapter ${chapter.chapterNumber} ("${chapter.title}") has no content.`,
        sectionId: id,
        sourceId: chapter.id,
      });
    } else if (chapter.content.trim().length > 0 && blocksToPlainText(blocks).trim() === "") {
      // Markup that parsed to nothing readable — a sign the stored content
      // is malformed rather than merely empty.
      issues.push({
        type: "malformed-content",
        severity: "blocking",
        message: `Chapter ${chapter.chapterNumber} ("${chapter.title}") contains content that could not be read.`,
        sectionId: id,
        sourceId: chapter.id,
      });
    }

    sections.push({
      id,
      role: "chapter",
      itemType: "chapter",
      title: chapter.title,
      number: chapter.chapterNumber,
      blocks,
      wordCount: countWords(chapter.content),
      includeInToc: true,
      sourceId: chapter.id,
      sourceVersion: chapter.currentVersion,
    });
  }

  // --- Back matter ------------------------------------------------------
  for (const item of back) {
    if (!item.isEnabled) continue;
    sections.push(matterSection(item, "back-matter", issues));
  }

  const toc = buildTableOfContents(sections, options.toc ?? DEFAULT_TOC_OPTIONS);
  for (const duplicate of findDuplicateTocTitles(toc)) {
    issues.push({
      type: "duplicate-toc-entry",
      severity: "warning",
      message: `More than one section is called "${duplicate}". Readers may find the table of contents confusing.`,
      sectionId: null,
      sourceId: null,
    });
  }

  const checksum = computeManuscriptChecksum({
    chapters: chapters.map((chapter) => ({ id: chapter.id, version: chapter.currentVersion })),
    frontMatter: front
      .filter((item) => item.isEnabled)
      .map((item) => ({ id: item.id, updatedAt: item.updatedAt.toISOString() })),
    backMatter: back
      .filter((item) => item.isEnabled)
      .map((item) => ({ id: item.id, updatedAt: item.updatedAt.toISOString() })),
    title: project.selectedTitle ?? project.title,
    subtitle: project.selectedSubtitle,
  });

  const plainText = sections
    .map((section) => `${section.title}\n${blocksToPlainText(section.blocks)}`)
    .join("\n\n")
    .trim();

  const document: AssembledDocument = {
    schemaVersion: 1,
    metadata: {
      title: project.selectedTitle ?? project.title,
      subtitle: project.selectedSubtitle,
      // Author name comes from front matter the author wrote, never from
      // their account profile — a pen name is common and the account email
      // is not something to print in a book.
      author: extractAuthorName(front),
      generatedAt: new Date().toISOString(),
      checksum,
    },
    sections,
    toc,
    // Summed from per-section counts, which are computed by the same
    // countWords everything else uses.
    wordCount: sections.reduce((total, section) => total + section.wordCount, 0),
  };

  return { document, issues, plainText };
}

function matterSection(
  item: FrontMatterItem | BackMatterItem,
  role: "front-matter" | "back-matter",
  issues: AssemblyIssue[],
): DocumentSection {
  const id = `${role}-${item.itemType}-${item.sortOrder}`;
  const blocks = parseBlocks(item.content, id);

  // Enabled but empty is almost always an oversight: the author turned on
  // a dedication and never wrote it, and it would export as a blank page.
  if (blocks.length === 0) {
    issues.push({
      type: "empty-matter-item",
      severity: "warning",
      message: `"${item.title}" is switched on but has no content. It would export as a blank page.`,
      sectionId: id,
      sourceId: item.id,
    });
  }

  return {
    id,
    role,
    itemType: item.itemType,
    title: item.title,
    number: null,
    blocks,
    wordCount: countWords(item.content),
    includeInToc: item.includeInToc,
    sourceId: item.id,
    sourceVersion: null,
  };
}

/**
 * The author's name, taken from the title page they filled in.
 *
 * Returns null rather than guessing. A book with no author line is a
 * fixable omission the review workspace reports; a book credited to the
 * wrong name because we inferred it from an account is worse.
 */
function extractAuthorName(front: FrontMatterItem[]): string | null {
  const titlePage = front.find((item) => item.itemType === "title-page" && item.isEnabled);
  if (!titlePage) return null;
  const match = titlePage.content.match(/by\s+([^<\n]{1,120})/i);
  return match ? match[1].trim() || null : null;
}
