import type { z } from "zod";

import { AiError } from "../errors";
import type { GenerationKind } from "../types";
import type {
  AiProvider,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from "../types";

/**
 * Deterministic provider for automated tests and local development.
 * Produces stable, obviously-synthetic content and validates it against the
 * request schema, so a schema drift breaks the test suite instead of
 * production. Never touches the network.
 */

const MOCK_POSITIONING = {
  positioningStatement:
    "[Mock] This book helps first-time managers run their first team with confidence through practical scripts.",
  refinedAngle: "[Mock] Scripts over theory: exact words for the hardest conversations.",
  marketGap:
    "[Mock] Competing books explain principles; none hand the reader the words to say.",
  audienceInsight: "[Mock] The reader fears looking incompetent more than making mistakes.",
  uniqueSellingPoints: [
    "[Mock] Word-for-word scripts for feedback conversations.",
    "[Mock] Built from real coaching sessions.",
    "[Mock] Designed for the first 90 days.",
  ],
  suggestedPromise: "[Mock] Run your first team without guessing.",
  risksToAvoid: [
    "[Mock] Positioning as generic leadership advice.",
    "[Mock] Promising outcomes the scripts cannot deliver.",
  ],
};

const MOCK_TITLE_STYLES = [
  "how-to",
  "benefit-driven",
  "curiosity",
  "authority",
  "direct",
  "provocative",
] as const;

const MOCK_TITLES = {
  options: Array.from({ length: 10 }, (_, index) => ({
    title: `[Mock] Title Option ${index + 1}`,
    subtitle: `[Mock] A subtitle naming the reader and outcome (${index + 1})`,
    style: MOCK_TITLE_STYLES[index % MOCK_TITLE_STYLES.length],
    rationale: `[Mock] Why option ${index + 1} fits this reader.`,
  })),
};

const mockChapter = (index: number) => ({
  title: `[Mock] Chapter ${index + 1}`,
  summary: `[Mock] What chapter ${index + 1} delivers for the reader.`,
  keyPoints: [
    `[Mock] Key point ${index + 1}.1`,
    `[Mock] Key point ${index + 1}.2`,
    `[Mock] Key point ${index + 1}.3`,
  ],
  readerOutcome: `[Mock] After chapter ${index + 1} the reader can apply the next step.`,
  estimatedWordCount: 2500,
  sections:
    index === 0
      ? [
          { title: "[Mock] Section A", summary: "[Mock] What section A covers." },
          { title: "[Mock] Section B", summary: "[Mock] What section B covers." },
        ]
      : null,
});

const MOCK_OUTLINE = {
  introduction: {
    summary: "[Mock] Establishes the reader's problem and the book's promise.",
    hook: "[Mock] Opens with the reader's most pressing challenge.",
  },
  chapters: Array.from({ length: 8 }, (_, index) => mockChapter(index)),
  conclusion: {
    summary: "[Mock] Ties the journey together.",
    callToAction: "[Mock] Invites the reader to take the desired next action.",
  },
};

/**
 * A chapter body long enough to be worth counting words in, and shaped
 * like what the real provider is asked for: plain prose with blank-line
 * paragraph breaks and no markup at all. If this ever contains a tag, the
 * conversion path is wrong.
 */
const MOCK_CHAPTER_BODY = [
  "[Mock] The opening paragraph earns the reader's attention by naming the problem they actually have.",
  "[Mock] The first key point is developed here with a concrete worked example the reader can follow step by step.",
  "[Mock] The second key point builds on the first, and the reader is shown exactly what to do differently tomorrow.",
  "[Mock] The closing paragraph consolidates what changed and points at what the next chapter takes up.",
].join("\n\n");

const MOCK_CHAPTER_DRAFT = {
  title: "[Mock] A Refined Chapter Title",
  body: MOCK_CHAPTER_BODY,
  summary: "[Mock] This chapter delivers the reader's first concrete win.",
  // The mock always reports a gap, so every test exercises the path where
  // the model declines to invent the author's material.
  gapsToFill: ["[Mock] The author's own client story belongs in the second section."],
};

const MOCK_SECTION = {
  title: "[Mock] A Refined Section Title",
  body: "[Mock] The section covers its own ground and stops before the next section's.\n\n[Mock] A second paragraph develops the point.",
};

const MOCK_PART = {
  body: "[Mock] A short passage written for exactly the requested part of the chapter.",
};

const MOCK_EDIT = {
  revised: "[Mock] The revised passage, returned on its own with nothing appended.",
  explanation: "[Mock] Tightened the phrasing and removed a hedge.",
};

const MOCK_CHAPTER_SUMMARY = {
  summary:
    "[Mock] The chapter establishes the problem, works through two key points, and closes on a concrete next step.",
  keyTakeaways: ["[Mock] The first takeaway.", "[Mock] The second takeaway."],
};

/**
 * A mock review.
 *
 * Every finding quotes nothing (`original_text: null`) on purpose. Real
 * findings are dropped unless their quotation is actually in the
 * manuscript, and a mock that invented a quotation would either be
 * filtered out — making the mock useless — or tempt someone to weaken the
 * filter. Structural findings quote nothing and are perfectly legitimate.
 *
 * It also always sets `requires_author_judgment` on the claim finding, so
 * every test exercises the path where the tool defers to the author
 * rather than adjudicating a fact.
 */
const MOCK_REVIEW = {
  review_summary:
    "[Mock] The chapters read consistently and deliver what the introduction promises.",
  strengths: ["[Mock] The opening states the reader's problem plainly."],
  risks: ["[Mock] Two chapters cover overlapping ground."],
  findings: [
    {
      finding_type: "possible-flow-issue",
      severity: "medium",
      chapter_reference: 1,
      section_reference: null,
      original_text: null,
      suggested_text: null,
      explanation: "[Mock] The chapter ends without setting up what follows.",
      confidence: 70,
      requires_author_judgment: false,
    },
    {
      finding_type: "unsupported-claim",
      severity: "low",
      chapter_reference: 2,
      section_reference: null,
      original_text: null,
      suggested_text: null,
      explanation:
        "[Mock] A statistic appears without a source. Only you can say where it came from.",
      confidence: 55,
      requires_author_judgment: true,
    },
  ],
  assumptions: ["[Mock] Chapters not shown in full were read only in summary."],
  chapters_reviewed: [1, 2],
};

const MOCK_DIGEST = {
  chapter_reference: 1,
  summary: "[Mock] What this chapter covers and delivers.",
  key_claims: ["[Mock] The first assertion.", "[Mock] The second assertion."],
  terminology: ["[Mock] A coined term"],
  tone_notes: "[Mock] Second person, direct, practical.",
};

const MOCK_OUTPUTS: Record<GenerationKind, unknown> = {
  positioning: MOCK_POSITIONING,
  titles: MOCK_TITLES,
  outline: MOCK_OUTLINE,
  "outline-chapter": { chapter: mockChapter(1) },
  // Phase 4: chapter writing.
  "chapter-draft-generation": MOCK_CHAPTER_DRAFT,
  "chapter-section-generation": MOCK_SECTION,
  "chapter-introduction-generation": MOCK_PART,
  "chapter-conclusion-generation": MOCK_PART,
  "chapter-transition-generation": MOCK_PART,
  "chapter-summary-generation": MOCK_CHAPTER_SUMMARY,
  "rewrite-selection": MOCK_EDIT,
  "expand-selection": MOCK_EDIT,
  "shorten-selection": MOCK_EDIT,
  "simplify-selection": MOCK_EDIT,
  "strengthen-selection": MOCK_EDIT,
  "tone-adjustment": MOCK_EDIT,
  "clarity-improvement": MOCK_EDIT,
  "grammar-improvement": MOCK_EDIT,
  "manuscript-review": MOCK_REVIEW,
  "chapter-digest": MOCK_DIGEST,
};

export function createMockProvider(): AiProvider {
  return {
    name: "mock",

    async generateStructured<Schema extends z.ZodType>(
      request: StructuredGenerationRequest<Schema>,
    ): Promise<StructuredGenerationResult<z.infer<Schema>>> {
      const sample = MOCK_OUTPUTS[request.kind];
      const parsed = request.schema.safeParse(sample);
      if (!parsed.success) {
        // A mock that no longer matches the schema is a bug in our code.
        throw new AiError(
          "invalid-output",
          `Mock output for "${request.kind}" no longer matches its schema`,
        );
      }
      return {
        output: parsed.data as z.infer<Schema>,
        model: "mock",
        inputTokens: Math.ceil((request.system.length + request.user.length) / 4),
        outputTokens: 500,
      };
    },
  };
}
