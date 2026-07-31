import type { DocumentSection, TocEntry } from "./document-types";
import { runsToText } from "./parse-blocks";

/**
 * Build the table of contents from the assembled sections.
 *
 * Generated, never hand-maintained: a TOC an author edits separately from
 * their manuscript is a TOC that goes wrong the moment they rename a
 * chapter. It is rebuilt on every assembly, so it cannot drift.
 *
 * Two rules that matter for export validity:
 *
 * 1. **Every entry id is unique.** Duplicate anchors produce broken
 *    internal links in DOCX and PDF — the second entry silently jumps to
 *    the first. Duplicates are disambiguated rather than dropped, so the
 *    reader still sees both chapters.
 * 2. **Order follows the document.** Front matter, chapters, back matter,
 *    in the order they are assembled, so the TOC and the book agree.
 */

export interface TocOptions {
  /** Include h2 headings inside chapters as sub-entries. */
  includeSectionHeadings: boolean;
  /** Cap on depth: 1 = sections only, 2 = plus their major headings. */
  maxDepth: 1 | 2;
}

export const DEFAULT_TOC_OPTIONS: TocOptions = {
  includeSectionHeadings: false,
  maxDepth: 1,
};

export function buildTableOfContents(
  sections: DocumentSection[],
  options: TocOptions = DEFAULT_TOC_OPTIONS,
): TocEntry[] {
  const entries: TocEntry[] = [];
  const usedIds = new Set<string>();

  const claimId = (candidate: string): string => {
    if (!usedIds.has(candidate)) {
      usedIds.add(candidate);
      return candidate;
    }
    let suffix = 2;
    while (usedIds.has(`${candidate}-${suffix}`)) suffix += 1;
    const unique = `${candidate}-${suffix}`;
    usedIds.add(unique);
    return unique;
  };

  for (const section of sections) {
    if (!section.includeInToc) continue;

    entries.push({
      id: claimId(section.id),
      title: tocTitle(section),
      level: 1,
      role: section.role,
      // Filled in later by paginating renderers; reflowable output has none.
      pageNumber: null,
    });

    if (options.includeSectionHeadings && options.maxDepth >= 2) {
      for (const block of section.blocks) {
        if (block.kind !== "heading" || block.level !== 2) continue;
        const text = runsToText(block.runs).trim();
        if (!text) continue;
        entries.push({
          id: claimId(block.id),
          title: text,
          level: 2,
          role: section.role,
          pageNumber: null,
        });
      }
    }
  }

  return entries;
}

/** Chapters read "3. Giving Hard Feedback"; matter reads as its own title. */
function tocTitle(section: DocumentSection): string {
  if (section.role === "chapter" && section.number !== null) {
    return `${section.number}. ${section.title}`;
  }
  return section.title;
}

/**
 * Duplicate *titles* the author probably did not intend.
 *
 * Distinct from duplicate ids, which are always a bug and are fixed
 * silently above. Two chapters genuinely called "Introduction" is a
 * judgement call, so it is surfaced as a finding rather than renamed.
 */
export function findDuplicateTocTitles(entries: TocEntry[]): string[] {
  const seen = new Map<string, number>();
  for (const entry of entries) {
    const key = entry.title.trim().toLowerCase();
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return [...seen.entries()].filter(([, count]) => count > 1).map(([title]) => title);
}
