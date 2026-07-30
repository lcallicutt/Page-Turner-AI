import { z } from "zod";
import { projectIdSchema } from "./project";
import {
  MAX_CHAPTER_CONTENT_LENGTH,
  MAX_SECTION_CONTENT_LENGTH,
  MAX_SELECTION_LENGTH,
} from "@/lib/manuscript/rich-text";

/**
 * Validation for every client input in the chapter writing studio.
 *
 * The rules the rest of the phase depends on:
 *
 * - Nothing here carries a user id, an ownership id, an access level, or a
 *   word count. The server derives the caller from the session and
 *   recomputes counts from stored content; a payload has no way to assert
 *   who it belongs to or how long it is.
 * - Every free-text field is bounded. Unbounded prose reaching a prompt is
 *   both a cost problem and an injection surface.
 * - Ids are UUIDs and are re-checked against ownership by the query that
 *   uses them; passing validation here proves only that a value is
 *   well-formed, never that the caller may touch it.
 */

export const MANUSCRIPT_LIMITS = {
  chapterTitle: 200,
  chapterSummary: 3000,
  sectionTitle: 200,
  sectionSummary: 2000,
  sectionsPerChapter: 20,
  briefText: 2000,
  briefListItem: 300,
  briefListLength: 12,
  sourceTitle: 200,
  sourceContent: 20000,
  sourceAttribution: 500,
  sourceNote: 500,
  styleNotes: 1500,
  instructions: 1000,
  content: MAX_CHAPTER_CONTENT_LENGTH,
  sectionContent: MAX_SECTION_CONTENT_LENGTH,
  selection: MAX_SELECTION_LENGTH,
} as const;

const chapterIdSchema = z.uuid("That chapter could not be found.");
const sectionIdSchema = z.uuid("That section could not be found.");
const sourceIdSchema = z.uuid("That source could not be found.");

const boundedText = (max: number, label: string) =>
  z.string().trim().max(max, `Keep ${label} under ${max} characters.`);

const boundedList = (max: number, itemMax: number, label: string) =>
  z
    .array(z.string().trim().max(itemMax, `Keep each ${label} under ${itemMax} characters.`))
    .max(max, `You can add at most ${max} ${label} entries.`);

/** Word targets are sanity-bounded so a typo cannot poison a prompt. */
const wordTargetSchema = z
  .number()
  .int("Word targets must be whole numbers.")
  .min(100, "A chapter needs at least a 100 word target.")
  .max(50_000, "Keep a chapter target under 50,000 words.");

// ---------------------------------------------------------------------------
// Manuscript
// ---------------------------------------------------------------------------

export const initializeManuscriptSchema = z.object({
  projectId: projectIdSchema,
});

// ---------------------------------------------------------------------------
// Writing profile
// ---------------------------------------------------------------------------

export const writingProfileSchema = z.object({
  projectId: projectIdSchema,
  person: z.enum(["first", "second", "third"]),
  formality: z.enum(["conversational", "balanced", "professional", "academic"]),
  humor: z.enum(["none", "light", "moderate", "heavy"]),
  storytelling: z.enum(["none", "light", "moderate", "heavy"]),
  dataUse: z.enum(["none", "light", "moderate", "heavy"]),
  readingLevel: z.enum(["general", "beginner", "intermediate", "advanced"]),
  useExamples: z.boolean(),
  useAnalogies: z.boolean(),
  useActionPrompts: z.boolean(),
  defaultChapterWordTarget: wordTargetSchema,
  styleNotes: boundedText(MANUSCRIPT_LIMITS.styleNotes, "your style notes").optional(),
  avoidNotes: boundedText(MANUSCRIPT_LIMITS.styleNotes, "your avoid list").optional(),
});

export type WritingProfileInput = z.infer<typeof writingProfileSchema>;

// ---------------------------------------------------------------------------
// Chapter brief
// ---------------------------------------------------------------------------

export const chapterBriefSchema = z.object({
  chapterId: chapterIdSchema,
  purpose: boundedText(MANUSCRIPT_LIMITS.briefText, "the chapter purpose").optional(),
  keyPoints: boundedList(
    MANUSCRIPT_LIMITS.briefListLength,
    MANUSCRIPT_LIMITS.briefListItem,
    "key point",
  ).optional(),
  readerOutcome: boundedText(MANUSCRIPT_LIMITS.briefText, "the reader outcome").optional(),
  mustInclude: boundedList(
    MANUSCRIPT_LIMITS.briefListLength,
    MANUSCRIPT_LIMITS.briefListItem,
    "must-include",
  ).optional(),
  mustAvoid: boundedList(
    MANUSCRIPT_LIMITS.briefListLength,
    MANUSCRIPT_LIMITS.briefListItem,
    "must-avoid",
  ).optional(),
  openingHook: boundedText(MANUSCRIPT_LIMITS.briefText, "the opening hook").optional(),
  closingTransition: boundedText(
    MANUSCRIPT_LIMITS.briefText,
    "the closing transition",
  ).optional(),
  targetWordCount: wordTargetSchema.nullish(),
  toneNotes: boundedText(MANUSCRIPT_LIMITS.briefText, "your tone notes").optional(),
});

export type ChapterBriefInput = z.infer<typeof chapterBriefSchema>;

// ---------------------------------------------------------------------------
// Chapter content
// ---------------------------------------------------------------------------

/**
 * A chapter save. `expectedVersion` is the concurrency token: the editor
 * sends the version it believes it is writing on top of, and the server
 * refuses the write if the chapter has moved on since. Note that the
 * client sends no word count — the server recomputes it from `content`.
 */
export const saveChapterSchema = z.object({
  chapterId: chapterIdSchema,
  expectedVersion: z.number().int().min(0),
  title: z
    .string()
    .trim()
    .min(1, "Chapters need a title.")
    .max(MANUSCRIPT_LIMITS.chapterTitle, "Keep chapter titles short."),
  content: z
    .string()
    .max(MANUSCRIPT_LIMITS.content, "That chapter is too long to save."),
});

export type SaveChapterInput = z.infer<typeof saveChapterSchema>;

export const chapterStatusSchema = z.object({
  chapterId: chapterIdSchema,
  status: z.enum(["not-started", "drafting", "drafted", "in-review", "approved"]),
});

export const approveChapterSchema = z.object({ chapterId: chapterIdSchema });

export const restoreChapterVersionSchema = z.object({
  chapterId: chapterIdSchema,
  version: z.number().int().min(1, "That version could not be found."),
});

export const compareChapterVersionsSchema = z.object({
  chapterId: chapterIdSchema,
  left: z.number().int().min(1),
  right: z.number().int().min(1),
});

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

export const saveSectionSchema = z.object({
  sectionId: sectionIdSchema,
  title: z
    .string()
    .trim()
    .min(1, "Sections need a title.")
    .max(MANUSCRIPT_LIMITS.sectionTitle),
  summary: boundedText(MANUSCRIPT_LIMITS.sectionSummary, "the section summary").optional(),
  content: z.string().max(MANUSCRIPT_LIMITS.sectionContent, "That section is too long."),
});

export const createSectionSchema = z.object({
  chapterId: chapterIdSchema,
  title: z
    .string()
    .trim()
    .min(1, "Sections need a title.")
    .max(MANUSCRIPT_LIMITS.sectionTitle),
  summary: boundedText(MANUSCRIPT_LIMITS.sectionSummary, "the section summary").optional(),
});

export const deleteSectionSchema = z.object({ sectionId: sectionIdSchema });

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

export const sourceSchema = z.object({
  projectId: projectIdSchema,
  title: z
    .string()
    .trim()
    .min(1, "Sources need a title.")
    .max(MANUSCRIPT_LIMITS.sourceTitle),
  sourceType: z.enum(["note", "story", "quote", "statistic", "interview", "framework", "reference"]),
  content: z
    .string()
    .trim()
    .min(1, "Add the material this source holds.")
    .max(MANUSCRIPT_LIMITS.sourceContent, "That source is too long."),
  attribution: boundedText(MANUSCRIPT_LIMITS.sourceAttribution, "the attribution").optional(),
});

export const updateSourceSchema = sourceSchema.extend({ sourceId: sourceIdSchema });

export const deleteSourceSchema = z.object({ sourceId: sourceIdSchema });

export const linkSourceSchema = z.object({
  chapterId: chapterIdSchema,
  sourceId: sourceIdSchema,
  note: boundedText(MANUSCRIPT_LIMITS.sourceNote, "the note").optional(),
});

export const unlinkSourceSchema = z.object({
  chapterId: chapterIdSchema,
  sourceId: sourceIdSchema,
});

// ---------------------------------------------------------------------------
// Generation requests
// ---------------------------------------------------------------------------

export const generateChapterSchema = z.object({
  chapterId: chapterIdSchema,
  instructions: boundedText(MANUSCRIPT_LIMITS.instructions, "your instructions").optional(),
});

export const generateSectionSchema = z.object({
  sectionId: sectionIdSchema,
  instructions: boundedText(MANUSCRIPT_LIMITS.instructions, "your instructions").optional(),
});

/** Which part of a chapter a targeted generation should write. */
export const chapterPartSchema = z.enum(["introduction", "conclusion", "transition"]);
export type ChapterPart = z.infer<typeof chapterPartSchema>;

export const generateChapterPartSchema = z.object({
  chapterId: chapterIdSchema,
  part: chapterPartSchema,
  instructions: boundedText(MANUSCRIPT_LIMITS.instructions, "your instructions").optional(),
});

export const generateChapterSummarySchema = z.object({ chapterId: chapterIdSchema });

// ---------------------------------------------------------------------------
// AI editing actions
// ---------------------------------------------------------------------------

/**
 * The editing actions offered on a selection. Each maps to its own
 * generation kind so the usage page can tell a one-sentence tweak apart
 * from a whole chapter.
 */
export const EDIT_ACTIONS = [
  "rewrite",
  "expand",
  "shorten",
  "simplify",
  "strengthen",
  "tone",
  "clarity",
  "grammar",
] as const;

export const editActionSchema = z.enum(EDIT_ACTIONS);
export type EditAction = z.infer<typeof editActionSchema>;

export const editSelectionSchema = z.object({
  chapterId: chapterIdSchema,
  action: editActionSchema,
  /**
   * The highlighted text, as plain text. Bounded hard: an editing action
   * is for a passage, and anything larger belongs to chapter generation.
   */
  selection: z
    .string()
    .trim()
    .min(1, "Select some text first.")
    .max(
      MANUSCRIPT_LIMITS.selection,
      "That selection is too long — select a smaller passage.",
    ),
  instructions: boundedText(MANUSCRIPT_LIMITS.instructions, "your instructions").optional(),
});

export type EditSelectionInput = z.infer<typeof editSelectionSchema>;

/**
 * Applying an accepted AI edit. The replacement text is sent back with the
 * surrounding save, so acceptance is an ordinary chapter write with the
 * usual version check — there is no path that lets AI output reach the
 * database without the author having seen it.
 */
export const applyEditSchema = z.object({
  chapterId: chapterIdSchema,
  expectedVersion: z.number().int().min(0),
  content: z.string().max(MANUSCRIPT_LIMITS.content),
});
