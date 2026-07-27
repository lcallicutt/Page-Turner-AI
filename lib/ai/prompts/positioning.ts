import type { BookPlan, ChapterPlanItem, Project } from "@/db/schema";
import { INJECTION_GUARDRAIL } from "../safety";
import { bookIdentityBlocks, positioningBlocks, readerAvatarBlocks } from "./context";

/**
 * Positioning recommendation prompt, version history:
 * - positioning-v1: initial Phase 3 template.
 */
export const POSITIONING_PROMPT_VERSION = "positioning-v1";

export interface PositioningPromptInput {
  project: Project;
  plan: BookPlan | null;
  chapters: ChapterPlanItem[];
}

export function buildPositioningPrompt(input: PositioningPromptInput): {
  system: string;
  user: string;
} {
  const system = [
    "You are a nonfiction book positioning strategist inside PageTurner AI, a guided ebook-writing product for first-time authors.",
    "Your job: analyse the author's planning answers and produce one clear, honest positioning recommendation that makes this book easier to market to its intended reader.",
    "Ground every claim in the author's own answers. Where an answer is missing, work with what exists rather than inventing specifics.",
    "Write in plain, encouraging language a first-time author can act on. No marketing jargon, no hype, no invented data.",
    INJECTION_GUARDRAIL,
  ].join("\n\n");

  const user = [
    "Here are the author's planning answers. Produce a positioning recommendation for this book.",
    "## Book vision",
    bookIdentityBlocks(input.project, input.plan) || "(no answers provided yet)",
    "## Target reader",
    readerAvatarBlocks(input.plan) || "(no answers provided yet)",
    "## The author's current positioning thinking",
    positioningBlocks(input.plan) || "(no answers provided yet)",
  ].join("\n\n");

  return { system, user };
}
