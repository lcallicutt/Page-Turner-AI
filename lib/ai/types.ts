import type { z } from "zod";

/**
 * Every AI feature in PageTurner is a *structured generation*: a versioned
 * prompt goes in, a Zod-validated object comes out. Providers implement this
 * one interface, so the rest of the app never knows which vendor (or the
 * test mock) produced a result.
 */

export const GENERATION_KINDS = [
  "positioning",
  "titles",
  "outline",
  "outline-chapter",
  // Phase 4: chapter writing.
  "chapter-draft-generation",
  "chapter-section-generation",
  "chapter-introduction-generation",
  "chapter-conclusion-generation",
  "chapter-transition-generation",
  "chapter-summary-generation",
  "rewrite-selection",
  "expand-selection",
  "shorten-selection",
  "simplify-selection",
  "strengthen-selection",
  "tone-adjustment",
  "clarity-improvement",
  "grammar-improvement",
  // Phase 5: manuscript review. One kind for every review lens, because
  // the duplicate-request lock is keyed on (project, kind, target) — a
  // per-lens kind would let ten concurrent reviews of the same book run.
  "manuscript-review",
  "chapter-digest",
  // Phase 6: publishing preparation.
  "book-description-generation",
  "book-description-revision",
  "keyword-ideation",
  "category-directions",
  "metadata-review",
  "readiness-summary",
  // Phase 7: launch planning and marketing.
  "launch-strategy",
  "launch-email-campaign",
  "launch-email-message",
  "launch-email-revision",
  "launch-subject-lines",
  "launch-social-campaign",
  "launch-social-post",
  "launch-platform-adaptation",
  "launch-cover-reveal",
  "launch-outreach",
  "launch-review-request",
  "launch-retrospective",
] as const;

export type GenerationKind = (typeof GENERATION_KINDS)[number];

/**
 * How much work a generation kind represents.
 *
 * The usage page groups requests by this rather than listing eighteen
 * kinds, because what an author wants to know is "how much of my allowance
 * went on whole chapters versus small tweaks". It also gives billing
 * somewhere obvious to hang differential pricing later without every
 * caller having to learn a new vocabulary.
 */
export const GENERATION_WEIGHTS = {
  "chapter-draft-generation": "chapter",
  "chapter-section-generation": "section",
  "chapter-introduction-generation": "section",
  "chapter-conclusion-generation": "section",
  "chapter-transition-generation": "small-edit",
  "chapter-summary-generation": "small-edit",
  "rewrite-selection": "small-edit",
  "expand-selection": "small-edit",
  "shorten-selection": "small-edit",
  "simplify-selection": "small-edit",
  "strengthen-selection": "small-edit",
  "tone-adjustment": "small-edit",
  "clarity-improvement": "small-edit",
  "grammar-improvement": "small-edit",
  // Their own weight rather than "chapter": a review reads chapters, it
  // does not write one, and the usage page telling an author their
  // allowance went on "full chapters" when it went on reviews would be
  // quietly wrong.
  "manuscript-review": "review",
  "chapter-digest": "review",
  // Publishing tools are their own bucket on the usage page.
  "book-description-generation": "publishing",
  "book-description-revision": "publishing",
  "keyword-ideation": "publishing",
  "category-directions": "publishing",
  "metadata-review": "publishing",
  "readiness-summary": "publishing",
  positioning: "planning",
  titles: "planning",
  outline: "planning",
  "outline-chapter": "planning",
  // Launch tools are their own bucket on the usage page.
  "launch-strategy": "launch",
  "launch-email-campaign": "launch",
  "launch-email-message": "launch",
  "launch-email-revision": "launch",
  "launch-subject-lines": "launch",
  "launch-social-campaign": "launch",
  "launch-social-post": "launch",
  "launch-platform-adaptation": "launch",
  "launch-cover-reveal": "launch",
  "launch-outreach": "launch",
  "launch-review-request": "launch",
  "launch-retrospective": "launch",
} as const satisfies Record<GenerationKind, string>;

export type GenerationWeight = (typeof GENERATION_WEIGHTS)[GenerationKind];

export function generationWeight(kind: GenerationKind): GenerationWeight {
  return GENERATION_WEIGHTS[kind];
}

export function isGenerationKind(value: unknown): value is GenerationKind {
  return typeof value === "string" && (GENERATION_KINDS as readonly string[]).includes(value);
}

export interface StructuredGenerationRequest<Schema extends z.ZodType> {
  /** What is being generated — recorded with every generation. */
  kind: GenerationKind;
  /** Version identifier of the prompt template that built this request. */
  promptVersion: string;
  /** System instructions. Never contains user-authored content. */
  system: string;
  /** The user turn: task framing plus delimited, sanitized user data. */
  user: string;
  /** Zod schema the provider must satisfy. */
  schema: Schema;
  /** Override for the configured default max output tokens. */
  maxTokens?: number;
}

export interface StructuredGenerationResult<T> {
  output: T;
  /** Model identifier reported by the provider (or "mock"). */
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProvider {
  readonly name: "anthropic" | "mock";
  generateStructured<Schema extends z.ZodType>(
    request: StructuredGenerationRequest<Schema>,
  ): Promise<StructuredGenerationResult<z.infer<Schema>>>;
}
