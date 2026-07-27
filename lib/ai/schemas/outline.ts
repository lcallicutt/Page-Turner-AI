import { z } from "zod";

export const outlineSectionOutputSchema = z.object({
  title: z.string().describe("Short section heading."),
  summary: z.string().describe("One or two sentences on what this section covers."),
});

export const outlineChapterOutputSchema = z.object({
  title: z.string().describe("Working chapter title."),
  summary: z.string().describe("Two to four sentences describing what the chapter delivers."),
  keyPoints: z
    .array(z.string())
    .describe("Three to six key points the chapter must cover, each one line."),
  readerOutcome: z
    .string()
    .describe("What the reader can do or understand after finishing this chapter."),
  estimatedWordCount: z
    .number()
    .describe(
      "Suggested word count for the chapter, consistent with the author's target total.",
    ),
  sections: z
    .array(outlineSectionOutputSchema)
    .nullable()
    .describe(
      "Optional section breakdown within the chapter. Null when the chapter is short enough not to need sections.",
    ),
});

/** Structured output for a full outline generation run. */
export const outlineOutputSchema = z.object({
  introduction: z.object({
    summary: z.string().describe("What the introduction establishes."),
    hook: z
      .string()
      .describe(
        "The opening hook — grounded in the reader's actual problem, no fabricated anecdotes presented as the author's own.",
      ),
  }),
  chapters: z
    .array(outlineChapterOutputSchema)
    .describe(
      "The chapter sequence. Respect the author's planned chapter list where one exists; refine rather than replace it.",
    ),
  conclusion: z.object({
    summary: z.string().describe("What the conclusion ties together."),
    callToAction: z
      .string()
      .describe(
        "The next step the reader is invited to take, aligned with the author's desired reader action.",
      ),
  }),
});

/** Structured output when regenerating a single chapter of an existing outline. */
export const outlineChapterRegenOutputSchema = z.object({
  chapter: outlineChapterOutputSchema,
});

export type OutlineSectionOutput = z.infer<typeof outlineSectionOutputSchema>;
export type OutlineChapterOutput = z.infer<typeof outlineChapterOutputSchema>;
export type OutlineOutput = z.infer<typeof outlineOutputSchema>;
export type OutlineChapterRegenOutput = z.infer<typeof outlineChapterRegenOutputSchema>;
