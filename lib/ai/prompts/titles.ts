import type { BookPlan, Project } from "@/db/schema";
import type { PositioningOutput } from "../schemas/positioning";
import { INJECTION_GUARDRAIL, userDataBlock } from "../safety";
import { bookIdentityBlocks, positioningBlocks, readerAvatarBlocks } from "./context";

/**
 * Title generation prompt, version history:
 * - titles-v1: initial Phase 3 template.
 */
export const TITLES_PROMPT_VERSION = "titles-v1";

export interface TitlesPromptInput {
  project: Project;
  plan: BookPlan | null;
  /** The positioning recommendation the author accepted, when one exists. */
  positioning: PositioningOutput | null;
}

export function buildTitlesPrompt(input: TitlesPromptInput): {
  system: string;
  user: string;
} {
  const system = [
    "You are a nonfiction book title specialist inside PageTurner AI, a guided ebook-writing product for first-time authors.",
    "Your job: generate exactly ten distinct title options (title plus subtitle) for the author's book, spanning a range of styles: how-to, benefit-driven, curiosity, authority, direct, and provocative.",
    "Titles must be specific to this book's reader and promise — never generic templates with the topic swapped in.",
    "Subtitles should name the reader and the outcome. Keep titles honest: no invented statistics, credentials, or guarantees the author's answers do not support.",
    INJECTION_GUARDRAIL,
  ].join("\n\n");

  const positioningSummary = input.positioning
    ? [
        "## Accepted positioning recommendation",
        // AI-generated, but stored and possibly edited — treat as data too.
        userDataBlock("positioning statement", input.positioning.positioningStatement),
        userDataBlock("suggested promise", input.positioning.suggestedPromise),
        userDataBlock("unique selling points", input.positioning.uniqueSellingPoints),
      ].join("\n\n")
    : "";

  const user = [
    "Here are the author's planning answers. Generate the ten title options.",
    "## Book vision",
    bookIdentityBlocks(input.project, input.plan) || "(no answers provided yet)",
    "## Target reader",
    readerAvatarBlocks(input.plan) || "(no answers provided yet)",
    "## Positioning",
    positioningBlocks(input.plan) || "(no answers provided yet)",
    positioningSummary,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, user };
}
