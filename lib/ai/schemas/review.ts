import { z } from "zod";

/**
 * Structured output for manuscript review.
 *
 * The single most important property: **a review returns findings, never a
 * rewritten manuscript.** There is no field anywhere in this schema that
 * could carry a replacement chapter, and `suggested_text` is bounded to a
 * passage. A model that wanted to rewrite the book has nowhere to put it.
 *
 * Bounds are enforced here rather than trusted, because an unbounded
 * `findings` array is a denial-of-wallet vector (100 findings × 2000
 * characters each) and an unbounded `suggested_text` is how a "review"
 * quietly becomes a rewrite.
 */

export const MAX_FINDINGS_PER_REVIEW = 25;
export const MAX_FINDING_TEXT = 1200;
export const MAX_EXPLANATION = 800;

export const reviewFindingTypeSchema = z.enum([
  "repeated-phrase",
  "repeated-concept",
  "inconsistent-term",
  "inconsistent-capitalization",
  "missing-transition",
  "weak-opening",
  "weak-conclusion",
  "missing-key-point",
  "reading-level-warning",
  "tone-inconsistency",
  "point-of-view-inconsistency",
  "possible-grammar-issue",
  "possible-clarity-issue",
  "possible-flow-issue",
  "unsupported-claim",
  "source-needed",
  "other",
]);

/**
 * Severities the model may assign.
 *
 * `blocking` is deliberately absent. Only deterministic checks — things
 * that are certainly wrong, like an unresolved placeholder — can stop an
 * export. A model's opinion, however confident, must not be able to lock
 * an author out of publishing their own book.
 */
export const reviewSeveritySchema = z.enum(["info", "low", "medium", "high"]);

export const reviewFindingSchema = z.object({
  finding_type: reviewFindingTypeSchema,
  severity: reviewSeveritySchema,
  /** Chapter number as shown to the author; null for manuscript-wide. */
  chapter_reference: z
    .number()
    .int()
    .min(1)
    .max(500)
    .nullable()
    .describe("The chapter number this concerns, or null if it spans the whole book."),
  section_reference: z
    .string()
    .max(200)
    .nullable()
    .describe("A heading or short locator within the chapter, if you can give one."),
  original_text: z
    .string()
    .max(MAX_FINDING_TEXT)
    .nullable()
    .describe(
      "The exact passage this concerns, quoted verbatim from the manuscript so it can be located. Null if the finding is about structure rather than specific words.",
    ),
  suggested_text: z
    .string()
    .max(MAX_FINDING_TEXT)
    .nullable()
    .describe(
      "A replacement for original_text only. Never a rewritten chapter. Null when the author needs to decide rather than swap words.",
    ),
  explanation: z
    .string()
    .max(MAX_EXPLANATION)
    .describe("Why this might be worth changing, addressed to the author."),
  confidence: z
    .number()
    .min(0)
    .max(100)
    .describe("How sure you are, 0-100. Be honest; low confidence is useful information."),
  requires_author_judgment: z
    .boolean()
    .describe(
      "True whenever the answer depends on the author's intent, their facts, or their lived experience — including deliberate repetition, any factual claim, and anything about their own story.",
    ),
});

export const reviewOutputSchema = z.object({
  review_summary: z
    .string()
    .max(2000)
    .describe("Two or three sentences on what you read and how it is working."),
  strengths: z
    .array(z.string().max(400))
    .max(6)
    .describe("What is genuinely working. Be specific; generic praise helps nobody."),
  risks: z
    .array(z.string().max(400))
    .max(6)
    .describe("What could weaken the book for its intended reader."),
  findings: z
    .array(reviewFindingSchema)
    .max(MAX_FINDINGS_PER_REVIEW)
    .describe(
      "Specific, actionable observations. Quality over quantity — a short list the author reads beats a long one they ignore.",
    ),
  assumptions: z
    .array(z.string().max(300))
    .max(5)
    .describe("Anything you had to assume, especially about material you were not shown."),
  chapters_reviewed: z
    .array(z.number().int().min(1).max(500))
    .describe("The chapter numbers you actually read in this request."),
});

/** A compact recap of one chapter, used for cross-chapter consistency. */
export const chapterDigestSchema = z.object({
  chapter_reference: z.number().int().min(1).max(500),
  summary: z.string().max(800).describe("What this chapter covers and delivers."),
  key_claims: z.array(z.string().max(300)).max(8).describe("The main assertions it makes."),
  terminology: z
    .array(z.string().max(100))
    .max(15)
    .describe("Distinctive terms, product names, or coinages this chapter uses."),
  tone_notes: z.string().max(400).describe("How the chapter reads: register, person, pace."),
});

export type ReviewFindingOutput = z.infer<typeof reviewFindingSchema>;
export type ReviewOutput = z.infer<typeof reviewOutputSchema>;
export type ChapterDigestOutput = z.infer<typeof chapterDigestSchema>;

/**
 * Drop findings that are unusable or duplicated.
 *
 * Runs after schema validation, because these are semantic problems a
 * schema cannot express: a finding whose `original_text` is not actually
 * in the manuscript cannot be located or applied, and two findings about
 * the same passage are noise.
 *
 * Returns what survived plus a count of what did not, so the review run
 * can record that it filtered rather than silently shrinking.
 */
export function filterUsableFindings(
  findings: ReviewFindingOutput[],
  manuscriptText: string,
): { kept: ReviewFindingOutput[]; dropped: number } {
  const normalized = manuscriptText.replace(/\s+/g, " ").toLowerCase();
  const seen = new Set<string>();
  const kept: ReviewFindingOutput[] = [];

  for (const finding of findings) {
    // A quoted passage the model invented cannot be shown in context or
    // applied to anything. Structural findings quote nothing and are fine.
    if (finding.original_text) {
      const needle = finding.original_text.replace(/\s+/g, " ").toLowerCase().trim();
      if (needle.length > 0 && !normalized.includes(needle)) continue;
    }

    // A suggestion identical to the original is not a suggestion.
    if (
      finding.suggested_text &&
      finding.original_text &&
      finding.suggested_text.trim() === finding.original_text.trim()
    ) {
      continue;
    }

    const key = `${finding.finding_type}|${finding.chapter_reference ?? "all"}|${(
      finding.original_text ?? finding.explanation
    )
      .slice(0, 120)
      .toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(finding);
  }

  return { kept, dropped: findings.length - kept.length };
}
