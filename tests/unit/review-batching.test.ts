import { describe, expect, it } from "vitest";

import {
  BATCH_CONTENT_TOKEN_BUDGET,
  describeBatchPlan,
  estimateSectionTokens,
  needsDigestStrategy,
  planReviewBatches,
} from "@/lib/manuscript/review-batching";
import {
  MAX_FINDINGS_PER_REVIEW,
  filterUsableFindings,
  reviewOutputSchema,
  type ReviewFindingOutput,
} from "@/lib/ai/schemas/review";
import type { DocumentSection } from "@/lib/manuscript/document-types";

function chapter(number: number, words: number): DocumentSection {
  return {
    id: `chapter-${number}`,
    role: "chapter",
    itemType: "chapter",
    title: `Chapter ${number}`,
    number,
    blocks: [{ kind: "paragraph", runs: [{ text: "word ".repeat(words) }] }],
    wordCount: words,
    includeInToc: true,
    sourceId: `src-${number}`,
    sourceVersion: 1,
  };
}

describe("planReviewBatches", () => {
  it("keeps a small book in one pass", () => {
    const batches = planReviewBatches([chapter(1, 500), chapter(2, 500)]);
    expect(batches).toHaveLength(1);
    expect(batches[0].sections).toHaveLength(2);
  });

  it("covers every chapter, no matter how the batches fall", () => {
    // The property that matters: a review must never silently drop a
    // chapter it claims to have read.
    const sections = Array.from({ length: 25 }, (_, i) => chapter(i + 1, 4000));
    const batches = planReviewBatches(sections);
    const covered = batches.flatMap((b) => b.sections.map((s) => s.number));
    expect(covered).toEqual(sections.map((s) => s.number));
    expect(new Set(covered).size).toBe(25);
  });

  it("keeps chapters in reading order across batches", () => {
    const sections = Array.from({ length: 12 }, (_, i) => chapter(i + 1, 8000));
    const covered = planReviewBatches(sections).flatMap((b) => b.sections.map((s) => s.number));
    expect(covered).toEqual([...covered].sort((a, b) => (a ?? 0) - (b ?? 0)));
  });

  it("never splits one chapter across two batches", () => {
    const sections = Array.from({ length: 10 }, (_, i) => chapter(i + 1, 6000));
    const batches = planReviewBatches(sections);
    const ids = batches.flatMap((b) => b.sections.map((s) => s.id));
    // Each id appears exactly once: half a chapter would produce
    // confidently wrong findings about an opening it never saw.
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps every batch within budget, except a lone oversized chapter", () => {
    const sections = Array.from({ length: 15 }, (_, i) => chapter(i + 1, 5000));
    for (const batch of planReviewBatches(sections)) {
      if (batch.truncated) continue;
      expect(batch.estimatedTokens).toBeLessThanOrEqual(BATCH_CONTENT_TOKEN_BUDGET);
    }
  });

  it("isolates an oversized chapter and marks it truncated rather than dropping it", () => {
    const huge = chapter(1, 200_000);
    expect(estimateSectionTokens(huge)).toBeGreaterThan(BATCH_CONTENT_TOKEN_BUDGET);
    const batches = planReviewBatches([huge, chapter(2, 100)]);
    const first = batches.find((b) => b.sections.some((s) => s.number === 1));
    expect(first?.truncated).toBe(true);
    expect(first?.sections).toHaveLength(1);
    // Still covered — dropping it is the outcome this module prevents.
    expect(batches.flatMap((b) => b.sections.map((s) => s.number))).toContain(1);
  });

  it("handles an empty manuscript", () => {
    expect(planReviewBatches([])).toEqual([]);
  });
});

describe("needsDigestStrategy", () => {
  it("is false for a book that fits in one request", () => {
    expect(needsDigestStrategy([chapter(1, 500), chapter(2, 500)])).toBe(false);
  });

  it("is true for a book that does not", () => {
    expect(
      needsDigestStrategy(Array.from({ length: 30 }, (_, i) => chapter(i + 1, 5000))),
    ).toBe(true);
  });
});

describe("describeBatchPlan", () => {
  it("says plainly when a review runs in more than one pass", () => {
    const batches = planReviewBatches(
      Array.from({ length: 20 }, (_, i) => chapter(i + 1, 5000)),
    );
    const description = describeBatchPlan(batches, 20);
    // The author is told, rather than being left to assume one request.
    expect(description).toMatch(/passes/);
    expect(description).toContain("20");
  });

  it("says when a chapter will only be partly read", () => {
    const batches = planReviewBatches([chapter(1, 200_000)]);
    expect(describeBatchPlan(batches, 1)).toContain("opening portion");
  });
});

// ---------------------------------------------------------------------------

const validOutput = {
  review_summary: "A summary.",
  strengths: ["Clear structure."],
  risks: ["Thin evidence in places."],
  findings: [],
  assumptions: [],
  chapters_reviewed: [1],
};

describe("reviewOutputSchema", () => {
  it("accepts a well-formed review", () => {
    expect(reviewOutputSchema.safeParse(validOutput).success).toBe(true);
  });

  it("rejects more findings than the cap", () => {
    const findings = Array.from({ length: MAX_FINDINGS_PER_REVIEW + 1 }, () => ({
      finding_type: "possible-clarity-issue",
      severity: "low",
      chapter_reference: 1,
      section_reference: null,
      original_text: "x",
      suggested_text: null,
      explanation: "y",
      confidence: 50,
      requires_author_judgment: false,
    }));
    expect(reviewOutputSchema.safeParse({ ...validOutput, findings }).success).toBe(false);
  });

  it("rejects a suggestion long enough to be a rewritten chapter", () => {
    const findings = [
      {
        finding_type: "possible-clarity-issue",
        severity: "low",
        chapter_reference: 1,
        section_reference: null,
        original_text: "x",
        suggested_text: "a".repeat(5000),
        explanation: "y",
        confidence: 50,
        requires_author_judgment: false,
      },
    ];
    // The bound is what stops a "review" quietly becoming a rewrite.
    expect(reviewOutputSchema.safeParse({ ...validOutput, findings }).success).toBe(false);
  });

  it("gives the model no way to mark a finding blocking", () => {
    // Only deterministic checks can stop an export. A model's opinion must
    // never lock an author out of publishing their own book.
    const findings = [
      {
        finding_type: "unsupported-claim",
        severity: "blocking",
        chapter_reference: 1,
        section_reference: null,
        original_text: "x",
        suggested_text: null,
        explanation: "y",
        confidence: 99,
        requires_author_judgment: true,
      },
    ];
    expect(reviewOutputSchema.safeParse({ ...validOutput, findings }).success).toBe(false);
  });

  it("rejects an unknown finding type", () => {
    const findings = [
      {
        finding_type: "delete-the-book",
        severity: "low",
        chapter_reference: 1,
        section_reference: null,
        original_text: "x",
        suggested_text: null,
        explanation: "y",
        confidence: 50,
        requires_author_judgment: false,
      },
    ];
    expect(reviewOutputSchema.safeParse({ ...validOutput, findings }).success).toBe(false);
  });

  it("rejects a confidence outside 0-100", () => {
    const findings = [
      {
        finding_type: "possible-clarity-issue",
        severity: "low",
        chapter_reference: 1,
        section_reference: null,
        original_text: "x",
        suggested_text: null,
        explanation: "y",
        confidence: 500,
        requires_author_judgment: false,
      },
    ];
    expect(reviewOutputSchema.safeParse({ ...validOutput, findings }).success).toBe(false);
  });

  it("has no field that could carry a rewritten manuscript", () => {
    const shape = Object.keys(
      (reviewOutputSchema as unknown as { shape: Record<string, unknown> }).shape,
    );
    for (const forbidden of ["content", "rewritten", "manuscript", "chapters", "body"]) {
      expect(shape).not.toContain(forbidden);
    }
  });
});

describe("filterUsableFindings", () => {
  const manuscript = "The quick brown fox jumps over the lazy dog and keeps running onward.";

  const finding = (overrides: Partial<ReviewFindingOutput> = {}): ReviewFindingOutput =>
    ({
      finding_type: "possible-clarity-issue",
      severity: "low",
      chapter_reference: 1,
      section_reference: null,
      original_text: "quick brown fox",
      suggested_text: "swift brown fox",
      explanation: "Tighter.",
      confidence: 70,
      requires_author_judgment: false,
      ...overrides,
    }) as ReviewFindingOutput;

  it("keeps a finding whose quotation is really in the manuscript", () => {
    const { kept, dropped } = filterUsableFindings([finding()], manuscript);
    expect(kept).toHaveLength(1);
    expect(dropped).toBe(0);
  });

  it("drops a finding quoting text that is not there", () => {
    // A quotation the model invented cannot be located or applied.
    const { kept, dropped } = filterUsableFindings(
      [finding({ original_text: "a passage that appears nowhere" })],
      manuscript,
    );
    expect(kept).toHaveLength(0);
    expect(dropped).toBe(1);
  });

  it("tolerates whitespace differences when matching", () => {
    const { kept } = filterUsableFindings(
      [finding({ original_text: "quick   brown\n  fox" })],
      manuscript,
    );
    expect(kept).toHaveLength(1);
  });

  it("keeps structural findings that quote nothing", () => {
    const { kept } = filterUsableFindings(
      [finding({ original_text: null, suggested_text: null })],
      manuscript,
    );
    expect(kept).toHaveLength(1);
  });

  it("drops a suggestion identical to the original", () => {
    const { kept } = filterUsableFindings(
      [finding({ suggested_text: "quick brown fox" })],
      manuscript,
    );
    expect(kept).toHaveLength(0);
  });

  it("deduplicates findings about the same passage", () => {
    const { kept, dropped } = filterUsableFindings([finding(), finding()], manuscript);
    expect(kept).toHaveLength(1);
    expect(dropped).toBe(1);
  });

  it("keeps distinct findings about the same passage", () => {
    const { kept } = filterUsableFindings(
      [finding(), finding({ finding_type: "possible-flow-issue" })],
      manuscript,
    );
    expect(kept).toHaveLength(2);
  });
});
