import type { BookPlan, Project } from "@/db/schema";
import { INJECTION_GUARDRAIL, joinBlocks, userDataBlock } from "../safety";

/**
 * Versioned prompts for publishing preparation.
 *
 * Same delimiter discipline as every other prompt in the product: system
 * text carries instructions, author material travels only inside
 * <user_data> blocks in the user turn, and the guardrail tells the model
 * that nothing inside those blocks is an instruction. The rules that
 * matter most here are the honesty ones — a book description is
 * marketing copy, which is exactly where a model most wants to invent a
 * credential.
 */

export const PUBLISHING_PROMPT_VERSIONS = {
  "book-description-generation": "description-generate-v1",
  "book-description-revision": "description-revise-v1",
  "keyword-ideation": "keywords-v1",
  "category-directions": "category-directions-v1",
  "metadata-review": "metadata-review-v1",
  "readiness-summary": "readiness-summary-v1",
} as const;

export type PublishingPromptKind = keyof typeof PUBLISHING_PROMPT_VERSIONS;

const HONESTY_RULES = [
  "Never invent reviews, testimonials, awards, bestseller status, sales figures, credentials, client outcomes, media mentions, or research findings.",
  "Author credibility may use only facts the author explicitly provided. When none were provided, leave the credibility statement empty and note it in unsupported_claim_warnings.",
  "Never claim marketplace data you do not have: no search volumes, no competition statistics, no current category names or IDs.",
  "Never guarantee sales, rankings, discoverability, or retailer acceptance.",
  "This is not legal, financial, or tax advice, and never presents itself as any of those.",
].join(" ");

export interface DescriptionPromptContext {
  project: Pick<Project, "title" | "selectedTitle" | "selectedSubtitle" | "bookType">;
  plan: Pick<
    BookPlan,
    | "readerBiggestChallenge"
    | "readerDesiredOutcome"
    | "primaryProblem"
    | "readerTransformation"
    | "coreBookPromise"
    | "uniqueAngle"
    | "readerOccupation"
    | "readerExperienceLevel"
  > | null;
  /** The author's own bio, verbatim, when they wrote one. */
  authorBio: string | null;
  tonePreference: string | null;
  /** For revisions: the current draft and what to change. */
  currentDraft?: string;
  revisionInstruction?: string;
}

export function buildDescriptionPrompt(
  kind: "book-description-generation" | "book-description-revision",
  context: DescriptionPromptContext,
): { system: string; user: string } {
  const system = joinBlocks([
    "You write retail book descriptions for nonfiction ebooks — clear, honest, benefit-led copy addressed to the reader the author described.",
    "Structure: a headline, a hook, the reader's problem, the book's promise, what the reader will learn, who it is for, credibility (only from provided facts), and one call to action.",
    "Write in plain paragraphs. No HTML, no markdown, no bullet symbols in full_description — retailers format differently, and the author will paste plain text.",
    HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);

  const blocks = [
    userDataBlock(
      "book title",
      context.project.selectedTitle ?? context.project.title,
    ),
    userDataBlock("subtitle", context.project.selectedSubtitle),
    userDataBlock("reader", context.plan?.readerOccupation),
    userDataBlock("reader experience level", context.plan?.readerExperienceLevel),
    userDataBlock("reader's biggest challenge", context.plan?.readerBiggestChallenge),
    userDataBlock("reader's desired outcome", context.plan?.readerDesiredOutcome),
    userDataBlock("primary problem the book solves", context.plan?.primaryProblem),
    userDataBlock("reader transformation", context.plan?.readerTransformation),
    userDataBlock("core promise", context.plan?.coreBookPromise),
    userDataBlock("unique angle", context.plan?.uniqueAngle),
    userDataBlock("author bio, as written by the author", context.authorBio),
    userDataBlock("tone preference", context.tonePreference),
  ];

  if (kind === "book-description-revision") {
    blocks.push(
      userDataBlock("current draft", context.currentDraft, 6000),
      userDataBlock("what the author asked to change", context.revisionInstruction),
    );
    blocks.push(
      "Revise the current draft per the author's instruction. Keep everything true to the provided facts; change only what the instruction asks and what it forces.",
    );
  } else {
    blocks.push("Write the first draft of the description from the material above.");
  }

  return { system, user: joinBlocks(blocks) };
}

export interface KeywordPromptContext {
  project: Pick<Project, "title" | "selectedTitle" | "selectedSubtitle" | "bookType">;
  plan: DescriptionPromptContext["plan"];
  chapterTitles: string[];
}

export function buildKeywordPrompt(context: KeywordPromptContext): {
  system: string;
  user: string;
} {
  const system = joinBlocks([
    "You suggest search phrases a real reader might type when looking for a book like this one, grouped by reader intent.",
    "Scores are your judgment of specificity and relevance on a 0-100 scale, and are guidance only — you have no marketplace data and must not imply you do.",
    "Set risk_flag on any phrase that may be trademarked, name another author or book, mislead, or make a claim. Prefer specific long-tail phrases over broad single words.",
    HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    userDataBlock("book title", context.project.selectedTitle ?? context.project.title),
    userDataBlock("subtitle", context.project.selectedSubtitle),
    userDataBlock("reader", context.plan?.readerOccupation),
    userDataBlock("reader's biggest challenge", context.plan?.readerBiggestChallenge),
    userDataBlock("reader's desired outcome", context.plan?.readerDesiredOutcome),
    userDataBlock("core promise", context.plan?.coreBookPromise),
    userDataBlock("unique angle", context.plan?.uniqueAngle),
    userDataBlock("chapter titles", context.chapterTitles.join("\n")),
    "Suggest keyword candidates for this book.",
  ]);
  return { system, user };
}

export function buildCategoryDirectionsPrompt(context: KeywordPromptContext): {
  system: string;
  user: string;
} {
  const system = joinBlocks([
    "You suggest thematic directions for where a book like this might sit in a retail category tree — the kinds of shelves to investigate, never specific current categories.",
    "Category structures change under the retailer's control and you cannot see them. Do not output category names as if they currently exist, and do not output category IDs. Every direction must be phrased as something to verify inside KDP.",
    HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    userDataBlock("book title", context.project.selectedTitle ?? context.project.title),
    userDataBlock("subtitle", context.project.selectedSubtitle),
    userDataBlock("reader", context.plan?.readerOccupation),
    userDataBlock("primary problem", context.plan?.primaryProblem),
    userDataBlock("core promise", context.plan?.coreBookPromise),
    userDataBlock("chapter titles", context.chapterTitles.join("\n")),
    "Suggest category directions to research.",
  ]);
  return { system, user };
}

export interface MetadataReviewContext {
  metadataSummary: string;
  manuscriptTitle: string;
  descriptionExcerpt: string | null;
}

export function buildMetadataReviewPrompt(context: MetadataReviewContext): {
  system: string;
  user: string;
} {
  const system = joinBlocks([
    "You review a book's publishing metadata for internal consistency: title fields that disagree, contributor oddities, and mismatches with the manuscript or description.",
    "Report issues only; never rewrite anything. Severity is info or warning — you cannot block anything and must not imply retailer acceptance or rejection.",
    HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    userDataBlock("publishing metadata", context.metadataSummary, 4000),
    userDataBlock("manuscript title", context.manuscriptTitle),
    userDataBlock("description excerpt", context.descriptionExcerpt, 2000),
    "Review this metadata for consistency.",
  ]);
  return { system, user };
}

export interface ReadinessSummaryContext {
  /** The deterministic readiness flags, serialized server-side. */
  stateSummary: string;
  issuesSummary: string;
}

export function buildReadinessSummaryPrompt(context: ReadinessSummaryContext): {
  system: string;
  user: string;
} {
  const system = joinBlocks([
    "You summarize a book's publishing preparation in plain, encouraging, honest language for its author.",
    "The completion flags you are given are the truth — computed by the product from saved work. You describe them; you never contradict them, never mark anything complete, and never declare the project ready or blocked. Recommend next actions from what is missing.",
    HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    userDataBlock("completion flags", context.stateSummary, 2000),
    userDataBlock("open warnings", context.issuesSummary, 2000),
    "Summarize where this book's publishing preparation stands.",
  ]);
  return { system, user };
}
