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

const MOCK_OUTPUTS: Record<GenerationKind, unknown> = {
  positioning: MOCK_POSITIONING,
  titles: MOCK_TITLES,
  outline: MOCK_OUTLINE,
  "outline-chapter": { chapter: mockChapter(1) },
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
