import { z } from "zod";
import { projectIdSchema, projectTitleSchema } from "./project";

/**
 * Validation for the AI workflow's client inputs. As everywhere else, every
 * free-text field is bounded, ids must be UUIDs, and nothing here carries a
 * user id — the server derives the caller from the session.
 */

export const AI_LIMITS = {
  subtitle: 300,
  chapterTitle: 200,
  chapterSummary: 2000,
  keyPoint: 300,
  keyPointsPerChapter: 10,
  readerOutcome: 1000,
  sectionTitle: 200,
  sectionSummary: 1000,
  sectionsPerChapter: 12,
  outlineChapters: 40,
  introConclusion: 3000,
  regenInstructions: 1000,
} as const;

export const acceptPositioningSchema = z.object({
  projectId: projectIdSchema,
  recommendationId: z.uuid("That recommendation could not be found."),
});

export const selectTitleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("option"),
    projectId: projectIdSchema,
    titleOptionId: z.uuid("That title option could not be found."),
  }),
  z.object({
    kind: z.literal("custom"),
    projectId: projectIdSchema,
    title: projectTitleSchema,
    subtitle: z
      .string()
      .trim()
      .max(AI_LIMITS.subtitle, `Keep the subtitle under ${AI_LIMITS.subtitle} characters.`)
      .optional(),
  }),
]);

export const regenerateChapterSchema = z.object({
  chapterIndex: z
    .number()
    .int()
    .min(0)
    .max(AI_LIMITS.outlineChapters - 1),
  instructions: z
    .string()
    .trim()
    .max(
      AI_LIMITS.regenInstructions,
      `Keep instructions under ${AI_LIMITS.regenInstructions} characters.`,
    )
    .optional(),
});

const outlineSectionEditSchema = z.object({
  title: z.string().trim().min(1, "Sections need a title.").max(AI_LIMITS.sectionTitle),
  summary: z.string().trim().max(AI_LIMITS.sectionSummary),
});

const outlineChapterEditSchema = z.object({
  title: z.string().trim().min(1, "Chapters need a title.").max(AI_LIMITS.chapterTitle),
  summary: z.string().trim().max(AI_LIMITS.chapterSummary).optional(),
  keyPoints: z
    .array(z.string().trim().max(AI_LIMITS.keyPoint))
    .max(AI_LIMITS.keyPointsPerChapter)
    .optional(),
  readerOutcome: z.string().trim().max(AI_LIMITS.readerOutcome).optional(),
  estimatedWordCount: z.number().int().min(0).max(1_000_000).nullish(),
  sections: z.array(outlineSectionEditSchema).max(AI_LIMITS.sectionsPerChapter).nullish(),
});

/** Full outline edit payload — saving writes a new version. */
export const saveOutlineSchema = z.object({
  projectId: projectIdSchema,
  /**
   * The outline version the editor was rendered from. The server refuses to
   * write when this is no longer the current version, so a late autosave
   * from a replaced editor cannot overwrite a freshly generated or restored
   * outline.
   */
  outlineId: z.uuid("That outline could not be found."),
  introductionSummary: z.string().trim().max(AI_LIMITS.introConclusion).optional(),
  introductionHook: z.string().trim().max(AI_LIMITS.introConclusion).optional(),
  conclusionSummary: z.string().trim().max(AI_LIMITS.introConclusion).optional(),
  conclusionCallToAction: z.string().trim().max(AI_LIMITS.introConclusion).optional(),
  chapters: z
    .array(outlineChapterEditSchema)
    .min(1, "An outline needs at least one chapter.")
    .max(
      AI_LIMITS.outlineChapters,
      `Outlines are limited to ${AI_LIMITS.outlineChapters} chapters.`,
    ),
});

export const restoreOutlineSchema = z.object({
  projectId: projectIdSchema,
  version: z.number().int().min(1),
});

export const approveOutlineSchema = z.object({
  projectId: projectIdSchema,
});

export type SaveOutlineInput = z.infer<typeof saveOutlineSchema>;
export type SelectTitleInput = z.infer<typeof selectTitleSchema>;
