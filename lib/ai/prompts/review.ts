import type { ManuscriptStyleSheet, Project, WritingProfile } from "@/db/schema";
import type { DocumentSection } from "@/lib/manuscript/document-types";
import { blocksToPlainText } from "@/lib/manuscript/parse-blocks";
import { INJECTION_GUARDRAIL, joinBlocks, userDataBlock } from "../safety";
import { writingVoiceInstructions } from "./chapter";

/**
 * Manuscript review prompts, version history:
 * - review-developmental-v1  structure, argument, and whether it delivers
 * - review-consistency-v1    terminology, facts, and continuity across chapters
 * - review-repetition-v1     repeated ideas, not repeated words
 * - review-tone-v1           register drift against the author's chosen voice
 * - review-pov-v1            person and address consistency
 * - review-reading-level-v1  is it pitched at the reader they described
 * - review-clarity-v1        ambiguity and tangled sentences
 * - review-flow-v1           transitions and pacing
 * - review-copyedit-v1       grammar, punctuation, usage
 * - review-custom-v1         the author's own question
 * - chapter-digest-v1        compact recap used for cross-chapter passes
 */
export const REVIEW_PROMPT_VERSIONS = {
  developmental: "review-developmental-v1",
  consistency: "review-consistency-v1",
  repetition: "review-repetition-v1",
  tone: "review-tone-v1",
  "point-of-view": "review-pov-v1",
  "reading-level": "review-reading-level-v1",
  clarity: "review-clarity-v1",
  flow: "review-flow-v1",
  copyedit: "review-copyedit-v1",
  custom: "review-custom-v1",
} as const;

export const CHAPTER_DIGEST_PROMPT_VERSION = "chapter-digest-v1";

export type ReviewKind = keyof typeof REVIEW_PROMPT_VERSIONS;

/**
 * What every review must and must not do.
 *
 * The critical rule is the last one. An editor who cannot distinguish
 * "this claim needs a source" from "this claim is false" will confidently
 * tell a first-time author their own lived experience is wrong. The tool
 * flags claims for the author to verify; it never adjudicates them.
 */
const REVIEW_RULES = [
  "You are reviewing a real author's nonfiction manuscript. You produce observations for them to consider, never edits. Your output is a list of findings, and the author decides what to do with each one.",
  "Quote the manuscript verbatim in original_text so each finding can be located. Never paraphrase a quotation — a finding that cannot be found in the text is useless.",
  "suggested_text replaces original_text and nothing more. Never propose a rewritten chapter, and never suggest a change larger than the passage you quoted.",
  "Be specific and be brief. A short list the author actually reads is worth more than an exhaustive one they ignore. Prefer the few findings that would most improve the book.",
  "Set requires_author_judgment to true whenever the right answer depends on the author's intent, their facts, or their life. Repetition is often deliberate teaching. A claim you cannot verify is not a claim you can call wrong.",
  "Never invent citations, statistics, publication data, testimonials, sales figures, or credentials. If a claim would be stronger with a source, say a source is needed — do not supply one, and do not assert the claim is false. You cannot verify facts; you can only notice what is unsupported.",
  "You are not a certified editor and this is not professional editorial review. Write as a thoughtful reader who noticed something, not as an authority issuing corrections.",
  "Never suggest imitating a specific living writer, and never reproduce long passages from other works.",
].join("\n\n");

const REVIEW_BRIEFS: Record<ReviewKind, string> = {
  developmental:
    "Review structure and substance. Does each chapter earn its place, deliver what it promises, and move the reader toward the book's stated outcome? Look for gaps in the argument, chapters that do not pull their weight, and promises the book makes but does not keep.",
  consistency:
    "Review continuity across chapters. Look for terminology used inconsistently, facts or numbers that contradict each other, concepts defined differently in different places, and references to material that is not actually in the book.",
  repetition:
    "Look for *ideas* repeated across chapters, not repeated words — deterministic checks already handle phrasing. For each one, judge whether the repetition looks like deliberate reinforcement (common and good in nonfiction) or unintentional restatement, and say which you think it is.",
  tone: "Review tonal consistency against the voice the author chose. Point out passages that drift into a different register — suddenly academic, suddenly salesy, suddenly casual — and quote them.",
  "point-of-view":
    "Review consistency of person and address. The author chose how to speak to their reader; find passages that switch between 'you', 'we', 'I', and 'they' in ways that would jar.",
  "reading-level":
    "Review whether the prose is pitched at the reader the author described. Point out passages that assume knowledge that reader would not have, and passages that over-explain what they already know.",
  clarity:
    "Review clarity. Find ambiguous references, sentences that need re-reading, undefined jargon, and logical connections that are implied but not made.",
  flow: "Review transitions and pacing. Find abrupt jumps between ideas, chapters that end without setting up what follows, and sections that stall.",
  copyedit:
    "Suggest copyediting corrections: grammar, punctuation, agreement, and usage. Quote the exact text and give the corrected version. Do not change voice, word choice, or sentence structure beyond what the correction requires.",
  custom: "Answer the author's specific review question about their manuscript.",
};

export interface ReviewPromptContext {
  project: Project;
  profile: WritingProfile | null;
  styleSheet: ManuscriptStyleSheet | null;
  /** The chapters in this batch. */
  sections: DocumentSection[];
  /** Digests of chapters *not* in this batch, for cross-chapter context. */
  digests: { chapter: number; summary: string }[];
  /** How many chapters the whole manuscript has, so the model knows its scope. */
  totalChapters: number;
  instructions: string | null;
}

/** Style-sheet rules the model should check against, as delimited data. */
function styleSheetBlocks(styleSheet: ManuscriptStyleSheet | null): string {
  if (!styleSheet) return "";
  const preferred = (styleSheet.preferredTerms ?? [])
    .map((rule) => `${rule.preferred} (not: ${rule.instead_of.join(", ")})`)
    .join("\n");
  const capitals = (styleSheet.capitalizationRules ?? [])
    .map((rule) => rule.correct)
    .join("\n");
  return joinBlocks([
    userDataBlock("preferred terminology", preferred),
    userDataBlock("terms to avoid", styleSheet.prohibitedTerms ?? []),
    userDataBlock("required capitalization", capitals),
    userDataBlock("point of view", styleSheet.pointOfView),
    userDataBlock("contractions", styleSheet.contractionPreference),
    userDataBlock("the author's own house rules", styleSheet.customRules),
  ]);
}

/**
 * Chapters in this batch, as delimited data.
 *
 * Bounded per chapter. A review of a 40,000-word book cannot send the
 * whole book, and truncating here is honest — the UI reports which
 * chapters a run covered, and a truncated chapter still yields useful
 * findings about its opening and structure.
 */
function chapterBlocks(sections: DocumentSection[]): string {
  return sections
    .map((section) => {
      const label =
        section.number !== null
          ? `Chapter ${section.number}: ${section.title}`
          : section.title;
      return userDataBlock(label, blocksToPlainText(section.blocks), 14000);
    })
    .filter(Boolean)
    .join("\n\n");
}

export function buildReviewPrompt(
  kind: ReviewKind,
  context: ReviewPromptContext,
): { system: string; user: string } {
  const system = [
    "You are an experienced nonfiction developmental editor working inside PageTurner AI, a guided ebook-writing product for first-time authors.",
    REVIEW_BRIEFS[kind],
    writingVoiceInstructions(context.profile),
    REVIEW_RULES,
    INJECTION_GUARDRAIL,
  ].join("\n\n");

  const chapterNumbers = context.sections
    .filter((section) => section.number !== null)
    .map((section) => section.number);

  const scopeNote =
    chapterNumbers.length === context.totalChapters
      ? `You are reading all ${context.totalChapters} chapters of this book.`
      : `You are reading ${chapterNumbers.length} of this book's ${context.totalChapters} chapters (${chapterNumbers.join(", ")}). Summaries of the others are provided for context — do not raise findings about chapters you were not given in full, and list only the chapters you actually read in chapters_reviewed.`;

  const user = [
    scopeNote,
    "## The book",
    joinBlocks([
      userDataBlock("book title", context.project.selectedTitle ?? context.project.title),
      userDataBlock("subtitle", context.project.selectedSubtitle),
    ]) || "(untitled)",
    "## The author's house style",
    styleSheetBlocks(context.styleSheet) || "(no style sheet set)",
    "## Chapters to review",
    chapterBlocks(context.sections) || "(no chapters in this batch)",
    "## Other chapters, in summary only",
    context.digests.length > 0
      ? userDataBlock(
          "chapter summaries",
          context.digests.map((d) => `Chapter ${d.chapter}: ${d.summary}`).join("\n\n"),
          8000,
        )
      : "(none)",
    "## The author's request",
    userDataBlock("instructions", context.instructions) || "(no specific request)",
  ].join("\n\n");

  return { system, user };
}

/**
 * Condense one chapter into a digest.
 *
 * This is what makes a cross-chapter consistency review possible without
 * sending the whole book: every chapter is digested once, then the
 * consistency pass reads digests rather than full text.
 */
export function buildChapterDigestPrompt(context: {
  project: Project;
  section: DocumentSection;
}): { system: string; user: string } {
  const system = [
    "You condense one chapter of a nonfiction book into a compact, factual digest that a later consistency review will read instead of the full chapter.",
    "Record what the chapter says, the terms it uses, and how it reads. Do not evaluate it, do not suggest improvements, and do not add anything the chapter does not contain.",
    INJECTION_GUARDRAIL,
  ].join("\n\n");

  const user = [
    `Digest chapter ${context.section.number ?? 1}.`,
    userDataBlock("chapter title", context.section.title),
    userDataBlock("chapter text", blocksToPlainText(context.section.blocks), 20000),
  ].join("\n\n");

  return { system, user };
}
