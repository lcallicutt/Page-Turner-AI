import { describe, expect, it } from "vitest";

import { createMockProvider } from "@/lib/ai/providers/mock";
import { AiError, userMessageForAiError, AI_USER_MESSAGES } from "@/lib/ai/errors";
import { outlineChapterRegenOutputSchema, outlineOutputSchema } from "@/lib/ai/schemas/outline";
import { positioningOutputSchema } from "@/lib/ai/schemas/positioning";
import { titlesOutputSchema } from "@/lib/ai/schemas/titles";
import type { GenerationKind } from "@/lib/ai/types";
import { z } from "zod";

const provider = createMockProvider();

function request<Schema extends z.ZodType>(kind: GenerationKind, schema: Schema) {
  return {
    kind,
    promptVersion: `${kind}-v1`,
    system: "system prompt",
    user: "user prompt",
    schema,
  };
}

/**
 * The mock provider is what the whole automated suite (and credential-free
 * local dev) runs against, so its outputs are validated against the exact
 * schemas the real provider is asked to satisfy. If a schema drifts, these
 * tests fail instead of production.
 */
describe("mock provider", () => {
  it("produces a valid positioning recommendation", async () => {
    const result = await provider.generateStructured(
      request("positioning", positioningOutputSchema),
    );
    expect(result.model).toBe("mock");
    expect(result.output.uniqueSellingPoints.length).toBeGreaterThanOrEqual(3);
    expect(result.output.positioningStatement).toContain("[Mock]");
  });

  it("produces exactly ten distinct title options", async () => {
    const result = await provider.generateStructured(request("titles", titlesOutputSchema));
    expect(result.output.options).toHaveLength(10);
    const titles = new Set(result.output.options.map((option) => option.title));
    expect(titles.size).toBe(10);
  });

  it("produces a full outline with chapters, intro, and conclusion", async () => {
    const result = await provider.generateStructured(request("outline", outlineOutputSchema));
    expect(result.output.chapters.length).toBeGreaterThanOrEqual(3);
    expect(result.output.introduction.hook).toBeTruthy();
    expect(result.output.conclusion.callToAction).toBeTruthy();
    // Sections are optional: the mock exercises both shapes.
    expect(result.output.chapters[0].sections).not.toBeNull();
    expect(result.output.chapters[1].sections).toBeNull();
  });

  it("produces a single-chapter regeneration", async () => {
    const result = await provider.generateStructured(
      request("outline-chapter", outlineChapterRegenOutputSchema),
    );
    expect(result.output.chapter.title).toBeTruthy();
    expect(result.output.chapter.keyPoints.length).toBeGreaterThan(0);
  });

  it("reports token usage without touching the network", async () => {
    const result = await provider.generateStructured(
      request("positioning", positioningOutputSchema),
    );
    expect(result.inputTokens).toBeGreaterThan(0);
    expect(result.outputTokens).toBeGreaterThan(0);
  });

  it("fails loudly when asked for a schema its sample cannot satisfy", async () => {
    const impossible = z.object({ fieldThatDoesNotExist: z.string() });
    await expect(
      provider.generateStructured(request("positioning", impossible)),
    ).rejects.toMatchObject({ code: "invalid-output" });
  });
});

describe("output schemas", () => {
  it("rejects a titles payload with a wrong shape", () => {
    expect(titlesOutputSchema.safeParse({ options: "not-an-array" }).success).toBe(false);
    expect(
      titlesOutputSchema.safeParse({
        options: [{ title: "T", subtitle: "S", style: "unknown-style", rationale: "R" }],
      }).success,
    ).toBe(false);
  });

  it("rejects an outline chapter without a title", () => {
    const outline = {
      introduction: { summary: "s", hook: "h" },
      conclusion: { summary: "s", callToAction: "c" },
      chapters: [
        {
          summary: "no title",
          keyPoints: [],
          readerOutcome: "",
          estimatedWordCount: 1,
          sections: null,
        },
      ],
    };
    expect(outlineOutputSchema.safeParse(outline).success).toBe(false);
  });
});

describe("AI error mapping", () => {
  it("maps every AiError code to its safe user message", () => {
    for (const code of Object.keys(AI_USER_MESSAGES) as (keyof typeof AI_USER_MESSAGES)[]) {
      expect(userMessageForAiError(new AiError(code, "internal detail"))).toBe(
        AI_USER_MESSAGES[code],
      );
    }
  });

  it("never exposes internal messages for unknown errors", () => {
    const message = userMessageForAiError(new Error("connection to db-host:5432 refused"));
    expect(message).toBe(AI_USER_MESSAGES.provider);
    expect(message).not.toContain("db-host");
  });
});
