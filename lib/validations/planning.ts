import { z } from "zod";
import { MAX_CHAPTERS } from "@/lib/planning/progress";
import { LIMITS, projectIdSchema, projectTitleSchema } from "./project";

/**
 * Planning validation comes in two strengths:
 *
 * - `*DraftSchema` — what autosave accepts. Every field is optional so
 *   partial work persists, but types and lengths are still enforced so no
 *   malformed value ever reaches the database.
 * - `*CompleteSchema` — what "this section is done" means. Used for step
 *   requirements and for gating plan completion.
 */

const shortText = z.string().trim().max(LIMITS.shortAnswer);
const longText = z.string().trim().max(LIMITS.longAnswer);

/** Empty strings arrive from cleared inputs; store them as NULL. */
const optionalShortText = shortText.optional().nullable();
const optionalLongText = longText.optional().nullable();

const stringList = z
  .array(z.string().trim().max(LIMITS.listItem))
  .max(LIMITS.listLength, `Add up to ${LIMITS.listLength} entries.`)
  .optional()
  .nullable();

export const READER_EXPERIENCE_LEVELS = [
  { value: "beginner", label: "Beginner" },
  { value: "some-experience", label: "Some experience" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "mixed", label: "Mixed audience" },
] as const;

export const WRITING_TIMES = [
  { value: "early-morning", label: "Early morning" },
  { value: "morning", label: "Morning" },
  { value: "afternoon", label: "Afternoon" },
  { value: "evening", label: "Evening" },
  { value: "late-night", label: "Late night" },
  { value: "flexible", label: "Flexible" },
] as const;

export const readerExperienceSchema = z.enum(READER_EXPERIENCE_LEVELS.map((l) => l.value));
export const writingTimeSchema = z.enum(WRITING_TIMES.map((t) => t.value));

// --- Step 1: Book Vision ---------------------------------------------------

export const bookVisionDraftSchema = z.object({
  workingTitle: projectTitleSchema.optional(),
  whyWriting: optionalLongText,
  readerTransformation: optionalLongText,
  primaryProblem: optionalLongText,
  desiredReaderAction: optionalLongText,
  personalConnection: optionalLongText,
});

export const bookVisionCompleteSchema = bookVisionDraftSchema.extend({
  // The form marks the working title required, so completion must enforce it
  // too — otherwise a cleared title would silently pass validation and leave
  // the project named whatever it was before.
  workingTitle: projectTitleSchema,
  whyWriting: longText.min(1, "Share what motivated you to write this book."),
  readerTransformation: longText.min(1, "Describe the change your reader should experience."),
  primaryProblem: longText.min(1, "Name the main problem your book solves."),
});

// --- Step 2: Reader Avatar -------------------------------------------------

export const readerAvatarDraftSchema = z.object({
  readerAgeRange: optionalShortText,
  readerOccupation: optionalShortText,
  readerExperienceLevel: readerExperienceSchema.optional().nullable(),
  readerBiggestChallenge: optionalLongText,
  readerDesiredOutcome: optionalLongText,
  readerCommonObjections: stringList,
  readerFears: stringList,
  readerMotivations: stringList,
});

export const readerAvatarCompleteSchema = readerAvatarDraftSchema.extend({
  readerExperienceLevel: readerExperienceSchema,
  readerBiggestChallenge: longText.min(1, "Describe your reader's biggest challenge."),
  readerDesiredOutcome: longText.min(1, "Describe the outcome your reader wants."),
});

// --- Step 3: Book Positioning ---------------------------------------------

export const positioningDraftSchema = z.object({
  uniqueAngle: optionalLongText,
  competingBooks: optionalLongText,
  bookDifference: optionalLongText,
  coreBookPromise: optionalLongText,
  credibilityReason: optionalLongText,
});

export const positioningCompleteSchema = positioningDraftSchema.extend({
  uniqueAngle: longText.min(1, "Describe your unique angle."),
  bookDifference: longText.min(1, "Explain what makes your book different."),
  coreBookPromise: longText.min(1, "State the core promise of your book."),
});

// --- Step 4: Writing Plan --------------------------------------------------

const wordCount = z
  .number()
  .int("Use a whole number of words.")
  .positive("Word counts must be greater than zero.")
  .max(500_000, "That target is beyond what this planner supports.");

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.")
  .refine(
    (value) => !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()),
    "Use a valid date.",
  );

const writingPlanShape = {
  targetWordCount: wordCount.optional().nullable(),
  dailyWordGoal: wordCount.optional().nullable(),
  weeklyWritingDays: z
    .number()
    .int()
    .min(1, "Choose at least one writing day per week.")
    .max(7, "A week has at most seven days.")
    .optional()
    .nullable(),
  plannedStartDate: isoDate.optional().nullable(),
  targetCompletionDate: isoDate.optional().nullable(),
  preferredWritingTime: writingTimeSchema.optional().nullable(),
};

type WritingPlanFields = {
  targetWordCount?: number | null;
  dailyWordGoal?: number | null;
  plannedStartDate?: string | null;
  targetCompletionDate?: string | null;
};

/**
 * Cross-field rules shared by draft and complete validation: a daily goal
 * larger than the whole book, or a completion date before the start date,
 * are always incoherent — even mid-draft.
 */
function applyWritingPlanRules<T extends z.ZodType<WritingPlanFields>>(schema: T) {
  return schema
    .refine(
      (data) =>
        !data.targetWordCount ||
        !data.dailyWordGoal ||
        data.dailyWordGoal <= data.targetWordCount,
      {
        message: "Your daily goal cannot exceed the whole book's word count.",
        path: ["dailyWordGoal"],
      },
    )
    .refine(
      (data) =>
        !data.plannedStartDate ||
        !data.targetCompletionDate ||
        data.targetCompletionDate >= data.plannedStartDate,
      {
        message: "The completion date cannot be before the start date.",
        path: ["targetCompletionDate"],
      },
    );
}

export const writingPlanDraftSchema = applyWritingPlanRules(z.object(writingPlanShape));

export const writingPlanCompleteSchema = applyWritingPlanRules(
  z.object({
    ...writingPlanShape,
    targetWordCount: wordCount,
    dailyWordGoal: wordCount,
    weeklyWritingDays: z.number().int().min(1).max(7),
  }),
);

// --- Step 5: Chapter Planner ----------------------------------------------

export const chapterPlanItemSchema = z.object({
  id: z.uuid().optional(),
  workingTitle: z.string().trim().max(LIMITS.title).optional().nullable(),
  mainTopic: optionalShortText,
  keyPoints: stringList,
  readerOutcome: optionalShortText,
  estimatedWordCount: z
    .number()
    .int()
    .min(0, "Word counts cannot be negative.")
    .max(200_000)
    .optional()
    .nullable(),
});

export const chapterPlanSchema = z.object({
  projectId: projectIdSchema,
  chapters: z
    .array(chapterPlanItemSchema)
    .max(MAX_CHAPTERS, `Plan up to ${MAX_CHAPTERS} chapters in this phase.`),
});

// --- Autosave payload ------------------------------------------------------

/**
 * One discriminated payload per step keeps autosave from mass-assigning
 * arbitrary columns: each variant only permits its own section's fields.
 */
export const planningStepPayloadSchema = z.discriminatedUnion("step", [
  z.object({
    step: z.literal("book-vision"),
    projectId: projectIdSchema,
    values: bookVisionDraftSchema,
  }),
  z.object({
    step: z.literal("reader-avatar"),
    projectId: projectIdSchema,
    values: readerAvatarDraftSchema,
  }),
  z.object({
    step: z.literal("positioning"),
    projectId: projectIdSchema,
    values: positioningDraftSchema,
  }),
  z.object({
    step: z.literal("writing-plan"),
    projectId: projectIdSchema,
    values: writingPlanDraftSchema,
  }),
]);

export const completePlanningSchema = z.object({ projectId: projectIdSchema });

export type BookVisionInput = z.infer<typeof bookVisionDraftSchema>;
export type ReaderAvatarInput = z.infer<typeof readerAvatarDraftSchema>;
export type PositioningInput = z.infer<typeof positioningDraftSchema>;
export type WritingPlanInput = z.infer<typeof writingPlanDraftSchema>;
export type ChapterPlanInput = z.infer<typeof chapterPlanSchema>;
export type PlanningStepPayload = z.infer<typeof planningStepPayloadSchema>;
