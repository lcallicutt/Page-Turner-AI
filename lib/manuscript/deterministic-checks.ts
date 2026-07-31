import type { AssembledDocument, AssemblyIssue, DocumentSection } from "./document-types";
import { blocksToPlainText, runsToText } from "./parse-blocks";
import type { ManuscriptStyleSheet } from "@/db/schema";

/**
 * Manuscript checks that need no AI.
 *
 * These run instantly, cost nothing, and are *certain* — a deterministic
 * check found something that is definitely there, where an AI review found
 * something it believes is there. That difference is surfaced in the UI,
 * and it is why these remain available when an author's AI allowance is
 * exhausted.
 *
 * Everything here is a pure function of the assembled document plus the
 * author's style sheet, so it is trivially testable and cannot depend on
 * request state.
 */

export interface CheckFinding {
  findingType: string;
  severity: "info" | "low" | "medium" | "high" | "blocking";
  title: string;
  description: string;
  originalText: string | null;
  suggestedText: string | null;
  locationReference: string | null;
  /** The chapter row this belongs to, or null for manuscript-wide. */
  sourceId: string | null;
  requiresAuthorJudgment: boolean;
}

/**
 * Placeholder patterns.
 *
 * Two families, kept separate on purpose:
 *
 * - `[AUTHOR: ...]` is *our* convention, written by Phase 4 generation
 *   when the model declined to invent the author's material. Finding one
 *   is certain.
 * - The bracketed prompts and bare TODO/TBD markers below are conventions
 *   authors use themselves.
 *
 * What is deliberately absent: a rule that treats *any* bracketed phrase
 * as a placeholder. Nonfiction is full of legitimate brackets — "[sic]",
 * an editorial insertion inside a quotation, a citation marker. Flagging
 * all of them would bury the real placeholders in noise, which is the
 * failure mode that makes authors stop reading findings.
 */
const PLACEHOLDER_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\[AUTHOR:[^\]]*\]/gi, label: "an AI-left placeholder for your own material" },
  { pattern: /\[(add|insert|write|include)\s+[^\]]{1,80}\]/gi, label: "a bracketed reminder" },
  {
    pattern: /\[(source needed|citation needed|add citation|add source)\]/gi,
    label: "a missing source marker",
  },
  { pattern: /\[(tk|tbd|todo)\]/gi, label: "a to-do marker" },
  // Bare markers, but only as standalone words — "TODO" inside "TODOs are
  // a productivity trap" is prose about to-dos, not a to-do.
  { pattern: /(?<![\w-])(TODO|TBD|FIXME|XXX)(?![\w-])/g, label: "a to-do marker" },
];

/** Paragraphs longer than this are hard to read on a phone. */
const LONG_PARAGRAPH_WORDS = 250;
/** A chapter this far under target is probably unfinished. */
const UNDER_TARGET_RATIO = 0.5;
/** A chapter this far over target usually wants splitting. */
const OVER_TARGET_RATIO = 1.6;
/** Phrases repeated at least this often across the book get reported. */
const PHRASE_REPEAT_THRESHOLD = 4;
/** Length of the n-gram used for phrase repetition. */
const PHRASE_LENGTH = 6;

export interface DeterministicCheckInput {
  document: AssembledDocument;
  /** Issues assembly already found; folded in so callers see one list. */
  assemblyIssues: AssemblyIssue[];
  styleSheet: ManuscriptStyleSheet | null;
  /** Per-chapter targets, keyed by the chapter's source id. */
  chapterTargets: Map<string, number | null>;
  /** Chapter briefs that ask for a conclusion or call to action. */
  chapterRequirements: Map<string, { needsConclusion: boolean; needsCallToAction: boolean }>;
}

export function runDeterministicChecks(input: DeterministicCheckInput): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const { document } = input;

  findings.push(...fromAssemblyIssues(input.assemblyIssues, document));
  findings.push(...checkPlaceholders(document));
  findings.push(...checkDuplicateChapterMetadata(document));
  findings.push(...checkDuplicateHeadings(document));
  findings.push(...checkRepeatedParagraphs(document));
  findings.push(...checkLongParagraphs(document));
  findings.push(...checkChapterLengths(document, input.chapterTargets));
  findings.push(...checkChapterRequirements(document, input.chapterRequirements));
  findings.push(...checkRepeatedPhrases(document));

  if (input.styleSheet) {
    findings.push(...checkStyleSheet(document, input.styleSheet));
  }

  return findings;
}

// ---------------------------------------------------------------------------

/** Assembly already found structural problems; present them as findings. */
function fromAssemblyIssues(
  issues: AssemblyIssue[],
  document: AssembledDocument,
): CheckFinding[] {
  const titleOf = new Map(document.sections.map((s) => [s.id, s.title]));
  return issues.map((issue) => ({
    findingType:
      issue.type === "missing-chapter-version" || issue.type === "empty-chapter"
        ? "malformed-content"
        : issue.type === "empty-matter-item"
          ? "malformed-content"
          : issue.type === "duplicate-toc-entry"
            ? "duplicate-heading"
            : "malformed-content",
    severity:
      issue.severity === "blocking"
        ? "blocking"
        : issue.severity === "warning"
          ? "medium"
          : "info",
    title:
      issue.type === "empty-chapter"
        ? "Chapter has no content"
        : issue.type === "missing-chapter-version"
          ? "Chapter has never been written"
          : issue.type === "empty-matter-item"
            ? "Enabled page is empty"
            : issue.type === "duplicate-toc-entry"
              ? "Duplicate table-of-contents entry"
              : "Content could not be read",
    description: issue.message,
    originalText: null,
    suggestedText: null,
    locationReference: issue.sectionId
      ? (titleOf.get(issue.sectionId) ?? issue.sectionId)
      : null,
    sourceId: issue.sourceId,
    requiresAuthorJudgment: false,
  }));
}

function checkPlaceholders(document: AssembledDocument): CheckFinding[] {
  const findings: CheckFinding[] = [];
  for (const section of document.sections) {
    const text = blocksToPlainText(section.blocks);
    for (const { pattern, label } of PLACEHOLDER_PATTERNS) {
      // Clone rather than reuse the module-level literal. Draining an
      // exec loop does reset lastIndex, so sharing happens to be safe
      // today — but PLACEHOLDER_PATTERNS is shared mutable state, and a
      // future early `break` or a stray `.test()` would silently start
      // skipping matches with no test able to see it. Cloning costs
      // nothing and removes the trap.
      const scanner = new RegExp(pattern.source, pattern.flags);
      let match: RegExpExecArray | null;
      while ((match = scanner.exec(text)) !== null) {
        findings.push({
          findingType: "unresolved-placeholder",
          severity: "blocking",
          title: "Unresolved placeholder",
          description: `${sectionLabel(section)} still contains ${label}: "${match[0]}". Readers would see this text in the published book.`,
          originalText: match[0],
          suggestedText: null,
          locationReference: sectionLabel(section),
          sourceId: section.sourceId,
          requiresAuthorJudgment: true,
        });
        if (match.index === scanner.lastIndex) scanner.lastIndex += 1;
      }
    }
  }
  return findings;
}

function checkDuplicateChapterMetadata(document: AssembledDocument): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const chapters = document.sections.filter((s) => s.role === "chapter");

  const byNumber = new Map<number, DocumentSection[]>();
  const byTitle = new Map<string, DocumentSection[]>();
  for (const chapter of chapters) {
    if (chapter.number !== null) {
      byNumber.set(chapter.number, [...(byNumber.get(chapter.number) ?? []), chapter]);
    }
    const key = chapter.title.trim().toLowerCase();
    if (key) byTitle.set(key, [...(byTitle.get(key) ?? []), chapter]);
  }

  for (const [number, group] of byNumber) {
    if (group.length < 2) continue;
    findings.push({
      findingType: "other",
      severity: "high",
      title: "Two chapters share a number",
      description: `${group.length} chapters are numbered ${number}. The table of contents and any cross-references will be ambiguous.`,
      originalText: null,
      suggestedText: null,
      locationReference: group.map(sectionLabel).join(", "),
      sourceId: group[0].sourceId,
      requiresAuthorJudgment: false,
    });
  }

  for (const [, group] of byTitle) {
    if (group.length < 2) continue;
    findings.push({
      findingType: "duplicate-heading",
      severity: "medium",
      title: "Two chapters share a title",
      description: `"${group[0].title}" is used by ${group.length} chapters. This may be intentional, but readers will find it confusing in the table of contents.`,
      originalText: group[0].title,
      suggestedText: null,
      locationReference: group.map(sectionLabel).join(", "),
      sourceId: group[0].sourceId,
      requiresAuthorJudgment: true,
    });
  }

  return findings;
}

function checkDuplicateHeadings(document: AssembledDocument): CheckFinding[] {
  const findings: CheckFinding[] = [];
  for (const section of document.sections) {
    const seen = new Map<string, number>();
    for (const block of section.blocks) {
      if (block.kind !== "heading") continue;
      const text = runsToText(block.runs).trim().toLowerCase();
      if (!text) continue;
      seen.set(text, (seen.get(text) ?? 0) + 1);
    }
    for (const [text, count] of seen) {
      if (count < 2) continue;
      findings.push({
        findingType: "duplicate-heading",
        severity: "low",
        title: "Repeated heading within a chapter",
        description: `"${text}" appears as a heading ${count} times in ${sectionLabel(section)}.`,
        originalText: text,
        suggestedText: null,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: true,
      });
    }
  }
  return findings;
}

function checkRepeatedParagraphs(document: AssembledDocument): CheckFinding[] {
  const findings: CheckFinding[] = [];
  for (const section of document.sections) {
    const paragraphs = section.blocks
      .filter((b) => b.kind === "paragraph")
      .map((b) => (b.kind === "paragraph" ? runsToText(b.runs).trim() : ""));

    for (let i = 1; i < paragraphs.length; i += 1) {
      // Adjacent identical paragraphs are almost always a copy-paste
      // accident rather than a stylistic choice.
      if (paragraphs[i].length > 40 && paragraphs[i] === paragraphs[i - 1]) {
        findings.push({
          findingType: "repeated-phrase",
          severity: "high",
          title: "Paragraph repeated back to back",
          description: `${sectionLabel(section)} contains the same paragraph twice in a row. This is usually a copy-and-paste slip.`,
          originalText: paragraphs[i].slice(0, 300),
          suggestedText: null,
          locationReference: sectionLabel(section),
          sourceId: section.sourceId,
          requiresAuthorJudgment: false,
        });
      }
    }
  }
  return findings;
}

function checkLongParagraphs(document: AssembledDocument): CheckFinding[] {
  const findings: CheckFinding[] = [];
  for (const section of document.sections) {
    for (const block of section.blocks) {
      if (block.kind !== "paragraph") continue;
      const text = runsToText(block.runs);
      const words = text.split(/\s+/).filter(Boolean).length;
      if (words <= LONG_PARAGRAPH_WORDS) continue;
      findings.push({
        findingType: "possible-clarity-issue",
        severity: "low",
        title: "Very long paragraph",
        description: `A paragraph in ${sectionLabel(section)} runs to ${words} words. On a phone screen that is a wall of text; consider breaking it up.`,
        originalText: text.slice(0, 200),
        suggestedText: null,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: true,
      });
    }
  }
  return findings;
}

function checkChapterLengths(
  document: AssembledDocument,
  targets: Map<string, number | null>,
): CheckFinding[] {
  const findings: CheckFinding[] = [];
  for (const section of document.sections) {
    if (section.role !== "chapter" || !section.sourceId) continue;
    const target = targets.get(section.sourceId);
    if (!target || target <= 0) continue;
    if (section.wordCount === 0) continue; // an empty chapter is its own finding

    if (section.wordCount < target * UNDER_TARGET_RATIO) {
      findings.push({
        findingType: "chapter-length-warning",
        severity: "medium",
        title: "Chapter is much shorter than planned",
        description: `${sectionLabel(section)} is ${section.wordCount} words against a target of ${target}. It may still be a partial draft.`,
        originalText: null,
        suggestedText: null,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: true,
      });
    } else if (section.wordCount > target * OVER_TARGET_RATIO) {
      findings.push({
        findingType: "chapter-length-warning",
        severity: "low",
        title: "Chapter is much longer than planned",
        description: `${sectionLabel(section)} is ${section.wordCount} words against a target of ${target}. Consider whether it is really two chapters.`,
        originalText: null,
        suggestedText: null,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: true,
      });
    }
  }
  return findings;
}

function checkChapterRequirements(
  document: AssembledDocument,
  requirements: Map<string, { needsConclusion: boolean; needsCallToAction: boolean }>,
): CheckFinding[] {
  const findings: CheckFinding[] = [];
  for (const section of document.sections) {
    if (section.role !== "chapter" || !section.sourceId) continue;
    const requirement = requirements.get(section.sourceId);
    if (!requirement) continue;
    if (section.wordCount === 0) continue;

    // The last two paragraphs are where a close would live.
    const paragraphs = section.blocks.filter((b) => b.kind === "paragraph");
    const tail = paragraphs
      .slice(-2)
      .map((b) => (b.kind === "paragraph" ? runsToText(b.runs) : ""))
      .join(" ")
      .toLowerCase();

    if (
      requirement.needsConclusion &&
      !/\b(in short|to sum|summar|conclusion|recap|takeaway|what this means)\b/.test(tail)
    ) {
      findings.push({
        findingType: "weak-conclusion",
        severity: "low",
        title: "No obvious conclusion",
        description: `Your brief for ${sectionLabel(section)} asked for a conclusion, but the chapter does not appear to close with one. This check looks for common signposting, so it can be wrong.`,
        originalText: null,
        suggestedText: null,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: true,
      });
    }

    if (
      requirement.needsCallToAction &&
      !/\b(try|start|do this|next step|action|exercise|practice|apply)\b/.test(tail)
    ) {
      findings.push({
        findingType: "missing-key-point",
        severity: "low",
        title: "No obvious call to action",
        description: `Your brief for ${sectionLabel(section)} asked for a call to action, but the closing paragraphs do not appear to contain one.`,
        originalText: null,
        suggestedText: null,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: true,
      });
    }
  }
  return findings;
}

/**
 * Phrases repeated across the whole book.
 *
 * Reported as *information*, never as a problem. Nonfiction reinforces its
 * core ideas deliberately, and an author who says "run a weekly one-on-one"
 * six times is probably teaching, not repeating themselves. The finding
 * exists so they can decide; it is explicitly marked as needing their
 * judgement.
 */
function checkRepeatedPhrases(document: AssembledDocument): CheckFinding[] {
  const counts = new Map<string, { count: number; sections: Set<string> }>();

  for (const section of document.sections) {
    if (section.role !== "chapter") continue;
    const words = blocksToPlainText(section.blocks)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);

    for (let i = 0; i + PHRASE_LENGTH <= words.length; i += 1) {
      const phrase = words.slice(i, i + PHRASE_LENGTH).join(" ");
      const entry = counts.get(phrase) ?? { count: 0, sections: new Set<string>() };
      entry.count += 1;
      entry.sections.add(sectionLabel(section));
      counts.set(phrase, entry);
    }
  }

  const findings: CheckFinding[] = [];
  for (const [phrase, entry] of counts) {
    if (entry.count < PHRASE_REPEAT_THRESHOLD) continue;
    findings.push({
      findingType: "repeated-phrase",
      severity: "info",
      title: "Phrase used repeatedly",
      description: `"${phrase}" appears ${entry.count} times across ${entry.sections.size} chapter${entry.sections.size === 1 ? "" : "s"}. Repetition is often deliberate in nonfiction — this is only worth changing if it reads as a tic.`,
      originalText: phrase,
      suggestedText: null,
      locationReference: [...entry.sections].join(", "),
      sourceId: null,
      requiresAuthorJudgment: true,
    });
  }

  // Longest first, and capped: a book will always have some repeated
  // six-word runs, and a hundred info findings buries the useful ones.
  return findings
    .sort((a, b) => (b.originalText?.length ?? 0) - (a.originalText?.length ?? 0))
    .slice(0, 15);
}

/** Consistency checks driven by the author's own style sheet. */
function checkStyleSheet(
  document: AssembledDocument,
  styleSheet: ManuscriptStyleSheet,
): CheckFinding[] {
  const findings: CheckFinding[] = [];

  for (const section of document.sections) {
    const text = blocksToPlainText(section.blocks);
    if (!text) continue;

    for (const rule of styleSheet.preferredTerms ?? []) {
      for (const wrong of rule.instead_of) {
        if (!wrong.trim()) continue;
        const scanner = new RegExp(`(?<![\\w-])${escapeRegex(wrong)}(?![\\w-])`, "gi");
        const matches = text.match(scanner);
        if (!matches) continue;
        findings.push({
          findingType: "inconsistent-term",
          severity: "low",
          title: `Prefer "${rule.preferred}"`,
          description: `${sectionLabel(section)} uses "${wrong}" ${matches.length} time${matches.length === 1 ? "" : "s"}. Your style sheet prefers "${rule.preferred}".${rule.note ? ` ${rule.note}` : ""}`,
          originalText: wrong,
          suggestedText: rule.preferred,
          locationReference: sectionLabel(section),
          sourceId: section.sourceId,
          requiresAuthorJudgment: false,
        });
      }
    }

    for (const term of styleSheet.prohibitedTerms ?? []) {
      if (!term.trim()) continue;
      const scanner = new RegExp(`(?<![\\w-])${escapeRegex(term)}(?![\\w-])`, "gi");
      const matches = text.match(scanner);
      if (!matches) continue;
      findings.push({
        findingType: "inconsistent-term",
        severity: "medium",
        title: `"${term}" is on your avoid list`,
        description: `${sectionLabel(section)} uses "${term}" ${matches.length} time${matches.length === 1 ? "" : "s"}.`,
        originalText: term,
        suggestedText: null,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: true,
      });
    }

    for (const rule of styleSheet.capitalizationRules ?? []) {
      if (!rule.term.trim()) continue;
      // Case-insensitive scan, then compare each hit against the exact
      // casing the author chose. Anything that differs is the finding.
      const scanner = new RegExp(`(?<![\\w-])${escapeRegex(rule.term)}(?![\\w-])`, "gi");
      const wrong = new Set<string>();
      let match: RegExpExecArray | null;
      while ((match = scanner.exec(text)) !== null) {
        if (match[0] !== rule.correct) wrong.add(match[0]);
        if (match.index === scanner.lastIndex) scanner.lastIndex += 1;
      }
      if (wrong.size === 0) continue;
      findings.push({
        findingType: "inconsistent-capitalization",
        severity: "low",
        title: `Capitalize as "${rule.correct}"`,
        description: `${sectionLabel(section)} writes it as ${[...wrong].map((w) => `"${w}"`).join(", ")}.`,
        originalText: [...wrong][0],
        suggestedText: rule.correct,
        locationReference: sectionLabel(section),
        sourceId: section.sourceId,
        requiresAuthorJudgment: false,
      });
    }
  }

  return findings;
}

function sectionLabel(section: DocumentSection): string {
  if (section.role === "chapter" && section.number !== null) {
    return `Chapter ${section.number}: ${section.title}`;
  }
  return section.title;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
