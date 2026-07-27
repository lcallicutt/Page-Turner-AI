import { z } from "zod";

/**
 * Structured output for a positioning recommendation.
 *
 * Constraint-light by design: the provider guarantees the *shape* via
 * structured outputs, while business rules (counts, lengths) are enforced
 * by the generation service after parsing. Rich `.describe()` text doubles
 * as instructions to the model.
 */
export const positioningOutputSchema = z.object({
  positioningStatement: z
    .string()
    .describe(
      "A one-to-two sentence positioning statement in the form: this book helps [reader] achieve [outcome] through [unique approach]. Grounded only in what the author provided.",
    ),
  refinedAngle: z
    .string()
    .describe(
      "A sharpened version of the author's unique angle — more specific and more marketable, but never inventing credentials or experience the author did not claim.",
    ),
  marketGap: z
    .string()
    .describe(
      "The gap this book fills relative to the competing books the author mentioned. If no competitors were provided, describe the gap implied by the reader's unsolved problem.",
    ),
  audienceInsight: z
    .string()
    .describe(
      "The single most important insight about the target reader that should drive the book's framing.",
    ),
  uniqueSellingPoints: z
    .array(z.string())
    .describe("Three to five concrete selling points, each one sentence."),
  suggestedPromise: z
    .string()
    .describe(
      "A refined core promise for the book cover and description — concrete and testable, no hype or fabricated statistics.",
    ),
  risksToAvoid: z
    .array(z.string())
    .describe(
      "Two to four positioning mistakes this specific book should avoid, each one sentence.",
    ),
});

export type PositioningOutput = z.infer<typeof positioningOutputSchema>;
