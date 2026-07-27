import { z } from "zod";

export const TITLE_STYLES = [
  "how-to",
  "benefit-driven",
  "curiosity",
  "authority",
  "direct",
  "provocative",
] as const;

export const titleOptionOutputSchema = z.object({
  title: z.string().describe("The main title. Short, memorable, specific to this book."),
  subtitle: z
    .string()
    .describe(
      "A subtitle that names the reader and the outcome. May be an empty string only when the title alone is fully self-explanatory.",
    ),
  style: z.enum(TITLE_STYLES).describe("Which naming style this option follows."),
  rationale: z
    .string()
    .describe("One or two sentences on why this title fits this reader and this positioning."),
});

/** Structured output for a title generation run. */
export const titlesOutputSchema = z.object({
  options: z
    .array(titleOptionOutputSchema)
    .describe(
      "Exactly ten distinct title options spanning several styles. No two options may share the same main title.",
    ),
});

export type TitleOptionOutput = z.infer<typeof titleOptionOutputSchema>;
export type TitlesOutput = z.infer<typeof titlesOutputSchema>;
