import { z } from "zod";

/**
 * Structured outputs for chapter writing.
 *
 * Prose comes back as plain text with blank-line paragraph breaks, never as
 * HTML. The model has no business choosing markup: `plainTextToRichText`
 * converts what it returns into the stored subset, and the sanitizer runs
 * over the result anyway. Asking for text rather than markup removes a
 * whole class of "the model emitted a tag we then had to decide about".
 */

const proseField = (description: string) =>
  z
    .string()
    .describe(
      `${description} Plain prose only — no HTML, no markdown headings, no bullet syntax. Separate paragraphs with a blank line.`,
    );

/** A full chapter draft. */
export const chapterDraftOutputSchema = z.object({
  title: z
    .string()
    .describe("The chapter title, refined if the working title can be improved."),
  body: proseField("The complete chapter, written in the author's voice."),
  summary: z
    .string()
    .describe("Two or three sentences summarizing what this chapter delivers to the reader."),
  /**
   * Surfaced to the author rather than acted on. When the chapter needs a
   * story, a statistic, or a credential the author never supplied, the
   * model must say so here instead of inventing one.
   */
  gapsToFill: z
    .array(z.string())
    .describe(
      "Places where the chapter would be stronger with material only the author can supply — a personal story, a real client result, a statistic they trust. Never invent these; list them here instead. Empty array if there are none.",
    ),
});

/** One section of a chapter, generated on its own. */
export const chapterSectionOutputSchema = z.object({
  title: z.string().describe("The section heading, refined if it can be improved."),
  body: proseField("The complete section."),
});

/** A targeted piece of a chapter: its opening, its close, or a bridge. */
export const chapterPartOutputSchema = z.object({
  body: proseField("The requested passage."),
});

/** An AI edit proposed for a passage the author highlighted. */
export const editSuggestionOutputSchema = z.object({
  revised: proseField("The revised passage, and nothing else."),
  /** Shown next to the proposal so the author can judge it before accepting. */
  explanation: z
    .string()
    .describe("One or two sentences on what changed and why, addressed to the author."),
});

/** A recap of a chapter as it currently stands. */
export const chapterSummaryOutputSchema = z.object({
  summary: z
    .string()
    .describe("Three to five sentences summarizing the chapter as written."),
  keyTakeaways: z
    .array(z.string())
    .describe("The two to five things a reader carries away from this chapter."),
});

export type ChapterDraftOutput = z.infer<typeof chapterDraftOutputSchema>;
export type ChapterSectionOutput = z.infer<typeof chapterSectionOutputSchema>;
export type ChapterPartOutput = z.infer<typeof chapterPartOutputSchema>;
export type EditSuggestionOutput = z.infer<typeof editSuggestionOutputSchema>;
export type ChapterSummaryOutput = z.infer<typeof chapterSummaryOutputSchema>;
