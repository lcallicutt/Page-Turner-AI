import type { BookPlan, ChapterPlanItem, Project } from "@/db/schema";
import type { OutlineChapterOutput } from "../schemas/outline";
import { INJECTION_GUARDRAIL, userDataBlock } from "../safety";
import {
  bookIdentityBlocks,
  chapterPlanBlocks,
  readerAvatarBlocks,
  selectedTitleBlocks,
  writingTargetBlocks,
} from "./context";

/**
 * Outline generation prompts, version history:
 * - outline-v1: initial Phase 3 full-outline template.
 * - outline-chapter-v1: initial Phase 3 single-chapter regeneration template.
 */
export const OUTLINE_PROMPT_VERSION = "outline-v1";
export const OUTLINE_CHAPTER_PROMPT_VERSION = "outline-chapter-v1";

export interface OutlinePromptInput {
  project: Project;
  plan: BookPlan | null;
  chapters: ChapterPlanItem[];
}

const OUTLINE_ROLE = [
  "You are a nonfiction book outlining specialist inside PageTurner AI, a guided ebook-writing product for first-time authors.",
  "The outline must serve the book's core promise: every chapter moves the reader measurably closer to the transformation the author described.",
  "Where the author already planned chapters, treat their sequence as the backbone — refine titles, sharpen summaries, and fill gaps rather than replacing their structure.",
  "Estimated word counts across all chapters should be consistent with the author's target word count when one is given.",
  "Only include a section breakdown for a chapter when it genuinely needs one; otherwise return null for sections.",
  "No invented anecdotes attributed to the author, no fabricated statistics, no filler chapters.",
].join("\n\n");

export function buildOutlinePrompt(input: OutlinePromptInput): {
  system: string;
  user: string;
} {
  const system = [OUTLINE_ROLE, INJECTION_GUARDRAIL].join("\n\n");

  const user = [
    "Here are the author's planning answers. Produce a complete outline: introduction, chapters, and conclusion.",
    "## Book vision",
    bookIdentityBlocks(input.project, input.plan) || "(no answers provided yet)",
    "## Chosen title",
    selectedTitleBlocks(input.project) || "(no title selected yet)",
    "## Target reader",
    readerAvatarBlocks(input.plan) || "(no answers provided yet)",
    "## Writing target",
    writingTargetBlocks(input.plan) || "(no target set)",
    "## Author's planned chapters",
    chapterPlanBlocks(input.chapters) ||
      "(the author has not planned chapters yet — propose a structure)",
  ].join("\n\n");

  return { system, user };
}

export interface OutlineChapterPromptInput extends OutlinePromptInput {
  /** The current outline's chapters, in order. */
  outlineChapters: Pick<OutlineChapterOutput, "title" | "summary">[];
  /** Zero-based index of the chapter to regenerate. */
  chapterIndex: number;
  /** Optional author guidance for the regeneration. */
  instructions: string | null;
}

export function buildOutlineChapterPrompt(input: OutlineChapterPromptInput): {
  system: string;
  user: string;
} {
  const system = [
    OUTLINE_ROLE,
    "You are regenerating exactly one chapter of an existing outline. The rest of the outline is fixed — the new chapter must fit its position, avoid duplicating neighbouring chapters, and preserve the book's overall arc.",
    INJECTION_GUARDRAIL,
  ].join("\n\n");

  const outlineSummary = input.outlineChapters
    .map((chapter, index) =>
      index === input.chapterIndex
        ? `Chapter ${index + 1} (REGENERATE THIS ONE): ${chapter.title}`
        : `Chapter ${index + 1}: ${chapter.title} — ${chapter.summary}`,
    )
    .join("\n");

  const user = [
    `Regenerate chapter ${input.chapterIndex + 1} of the outline below. Return only that chapter.`,
    "## Current outline",
    userDataBlock("current outline chapters", outlineSummary, 12000),
    input.instructions
      ? [
          "## Author's guidance for this regeneration",
          userDataBlock("regeneration instructions", input.instructions),
        ].join("\n\n")
      : "",
    "## Book vision",
    bookIdentityBlocks(input.project, input.plan) || "(no answers provided yet)",
    "## Chosen title",
    selectedTitleBlocks(input.project) || "(no title selected yet)",
    "## Target reader",
    readerAvatarBlocks(input.plan) || "(no answers provided yet)",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, user };
}
