import { z } from "zod";

/**
 * Structured output for publishing preparation.
 *
 * Common thread: every schema has somewhere for the model to put its
 * doubts (`assumptions`, `risk_flags`, `unsupported_claim_warnings`) and
 * nowhere to put fabrications — no search-volume field, no category-id
 * field, no review or award field. A model that wanted to invent
 * marketplace data has no slot for it.
 *
 * AI output is advice on every one of these paths. Nothing a model
 * returns marks a task complete, approves a description, or changes
 * readiness — those state changes take an explicit author action.
 */

const bounded = (max: number) => z.string().trim().min(1).max(max);

// --- Book description ----------------------------------------------------

export const descriptionOutputSchema = z.object({
  headline: bounded(200).describe("A one-line headline for the top of the description."),
  hook: bounded(500).describe("The opening lines that earn the next paragraph."),
  problem: bounded(600).describe("The reader's problem, in language they would use."),
  promise: bounded(500).describe("What the book delivers, grounded in the plan."),
  benefits: z
    .array(bounded(300))
    .min(2)
    .max(8)
    .describe("Concrete things the reader will be able to do."),
  audience: bounded(400).describe("Who the book is for, stated plainly."),
  credibility_statement: z
    .string()
    .trim()
    .max(400)
    .describe(
      "Author credibility using ONLY facts the author provided. Empty string when none were provided — never invent any.",
    ),
  call_to_action: bounded(300),
  full_description: bounded(4500).describe(
    "The assembled description, ready to edit. Plain paragraphs; no HTML.",
  ),
  assumptions: z
    .array(bounded(300))
    .max(6)
    .describe("Anything assumed because the inputs did not say."),
  unsupported_claim_warnings: z
    .array(bounded(300))
    .max(6)
    .describe(
      "Anything in the draft the author must verify or personalize before using.",
    ),
});

// --- Keywords -------------------------------------------------------------

export const keywordCandidateSchema = z.object({
  phrase: bounded(120),
  intent: z.enum([
    "problem-aware",
    "solution-aware",
    "outcome-focused",
    "audience-focused",
    "topic-focused",
    "use-case-focused",
    "format-focused",
    "long-tail",
  ]),
  rationale: bounded(300).describe("Why a reader would type this."),
  specificity: z.number().min(0).max(100).describe("Guidance score, not market data."),
  relevance: z.number().min(0).max(100).describe("Guidance score, not market data."),
  risk_flag: z
    .string()
    .trim()
    .max(200)
    .describe(
      "Non-empty when the phrase may be trademarked, name a competitor, mislead, or breach retailer policy. Empty when no concern.",
    ),
});

export const keywordOutputSchema = z.object({
  keyword_candidates: z.array(keywordCandidateSchema).min(5).max(30),
  keyword_groups: z
    .array(z.object({ group: bounded(80), phrases: z.array(bounded(120)).max(15) }))
    .max(8)
    .describe("Candidates grouped by reader intent."),
  reader_intents: z.array(bounded(200)).max(8),
  excluded_terms: z
    .array(z.object({ phrase: bounded(120), reason: bounded(200) }))
    .max(10)
    .describe("Phrases considered and rejected, with the reason."),
  assumptions: z.array(bounded(300)).max(6),
  risk_flags: z.array(bounded(300)).max(8),
});

// --- Category directions --------------------------------------------------

export const categoryDirectionsSchema = z.object({
  thematic_directions: z.array(bounded(300)).min(2).max(8),
  audience_directions: z.array(bounded(300)).max(6),
  problem_directions: z.array(bounded(300)).max(6),
  outcome_directions: z.array(bounded(300)).max(6),
  comparable_title_notes: z
    .array(bounded(300))
    .max(6)
    .describe(
      "How to research comparable titles' categories — never invented comparables presented as fact.",
    ),
  verification_required: z
    .literal(true)
    .describe(
      "Always true: category structures change, and every direction must be verified inside KDP.",
    ),
});

// --- Metadata review ------------------------------------------------------

export const metadataReviewSchema = z.object({
  issues: z
    .array(
      z.object({
        field: bounded(60),
        concern: bounded(400),
        severity: z.enum(["info", "warning"]),
      }),
    )
    .max(12)
    .describe("Inconsistencies between metadata, manuscript, and description."),
  assumptions: z.array(bounded(300)).max(6),
});

// --- Readiness summary ----------------------------------------------------

export const readinessSummarySchema = z.object({
  strengths: z.array(bounded(300)).max(6),
  missing_items: z.array(bounded(300)).max(10),
  warnings: z.array(bounded(300)).max(8),
  recommended_next_actions: z.array(bounded(300)).min(1).max(6),
  assumptions: z.array(bounded(300)).max(6),
});

export type DescriptionOutput = z.infer<typeof descriptionOutputSchema>;
export type KeywordOutput = z.infer<typeof keywordOutputSchema>;
export type CategoryDirectionsOutput = z.infer<typeof categoryDirectionsSchema>;
export type MetadataReviewOutput = z.infer<typeof metadataReviewSchema>;
export type ReadinessSummaryOutput = z.infer<typeof readinessSummarySchema>;
