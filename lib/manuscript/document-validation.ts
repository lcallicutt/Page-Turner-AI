import type { AssembledDocument, AssemblyIssue, BlockNode } from "./document-types";
import { runsToText } from "./parse-blocks";

/**
 * Structural checks on an assembled document.
 *
 * These run before any renderer touches it, because the failure modes they
 * catch produce *silently wrong output* rather than errors: a heading
 * hierarchy that jumps from h1 to h3 renders fine and navigates badly; a
 * duplicate anchor makes a table-of-contents entry jump to the wrong
 * chapter without complaining.
 */

/** Structural problems share the assembly issue shape. */
export type StructureIssue = AssemblyIssue;

/** Every check that can be run without knowing the output format. */
export function validateDocumentStructure(document: AssembledDocument): StructureIssue[] {
  const issues: StructureIssue[] = [];

  if (document.sections.length === 0) {
    issues.push({
      type: "empty-chapter",
      severity: "blocking",
      message: "This manuscript has no sections to export.",
      sectionId: null,
      sourceId: null,
    });
    return issues;
  }

  const chapters = document.sections.filter((section) => section.role === "chapter");
  if (chapters.length === 0) {
    issues.push({
      type: "empty-chapter",
      severity: "blocking",
      message: "This manuscript has no chapters.",
      sectionId: null,
      sourceId: null,
    });
  }
  if (chapters.length > 0 && chapters.every((chapter) => chapter.wordCount === 0)) {
    issues.push({
      type: "empty-chapter",
      severity: "blocking",
      message: "None of the chapters have any content yet.",
      sectionId: null,
      sourceId: null,
    });
  }

  // Anchor uniqueness. The TOC builder disambiguates its own entries, but
  // heading ids inside sections come from the parser and could still
  // collide if two sections were given the same prefix.
  const anchors = new Set<string>();
  for (const section of document.sections) {
    if (anchors.has(section.id)) {
      issues.push({
        type: "duplicate-toc-entry",
        severity: "warning",
        message: `Two sections share the internal id "${section.id}"; internal links may point at the wrong one.`,
        sectionId: section.id,
        sourceId: section.sourceId,
      });
    }
    anchors.add(section.id);

    for (const block of section.blocks) {
      if (block.kind !== "heading") continue;
      if (anchors.has(block.id)) {
        issues.push({
          type: "duplicate-toc-entry",
          severity: "warning",
          message: `Two headings share the internal id "${block.id}".`,
          sectionId: section.id,
          sourceId: section.sourceId,
        });
      }
      anchors.add(block.id);
    }

    issues.push(...validateHeadingHierarchy(section.blocks, section.id, section.sourceId));
  }

  // Every TOC entry must point at something that exists, or the link is
  // dead in both DOCX and PDF.
  for (const entry of document.toc) {
    if (!anchors.has(entry.id)) {
      issues.push({
        type: "duplicate-toc-entry",
        severity: "warning",
        message: `The table of contents links to "${entry.title}", which is not in the document.`,
        sectionId: null,
        sourceId: null,
      });
    }
  }

  return issues;
}

/**
 * Headings must descend one level at a time.
 *
 * A section whose first heading is h3, or that jumps h2 → (nothing) → h3
 * without an intervening h2, reads correctly on screen but produces a
 * broken outline in Word's navigation pane and in an accessible PDF's tag
 * tree. Screen-reader users navigate by heading level.
 */
export function validateHeadingHierarchy(
  blocks: BlockNode[],
  sectionId: string,
  sourceId: string | null,
): StructureIssue[] {
  const issues: StructureIssue[] = [];
  // Sections themselves are the h1; their contents start at h2.
  let previousLevel = 1;

  for (const block of blocks) {
    if (block.kind !== "heading") continue;
    if (block.level > previousLevel + 1) {
      issues.push({
        type: "malformed-content",
        severity: "warning",
        message: `"${runsToText(block.runs).trim()}" jumps from heading level ${previousLevel} to ${block.level}. Readers navigating by headings will find a gap.`,
        sectionId,
        sourceId,
      });
    }
    previousLevel = block.level;
  }

  return issues;
}

/** Whether anything found here should stop a *final* export. */
export function hasBlockingIssues(issues: AssemblyIssue[]): boolean {
  return issues.some((issue) => issue.severity === "blocking");
}

export function summarizeIssues(issues: AssemblyIssue[]): {
  blocking: number;
  warning: number;
  info: number;
} {
  return {
    blocking: issues.filter((issue) => issue.severity === "blocking").length,
    warning: issues.filter((issue) => issue.severity === "warning").length,
    info: issues.filter((issue) => issue.severity === "info").length,
  };
}
