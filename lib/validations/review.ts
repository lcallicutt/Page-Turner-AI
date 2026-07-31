import { z } from "zod";
import { projectIdSchema } from "./project";

/**
 * Validation for the review, formatting, and export inputs.
 *
 * Same rules as every other phase: nothing carries a user id, an
 * ownership id, a word count, a readiness figure, or a usage total. The
 * server derives all of those. Ids are UUIDs and are re-checked against
 * ownership by the query that uses them.
 */

export const REVIEW_LIMITS = {
  matterTitle: 200,
  matterContent: 60_000,
  searchTerm: 200,
  replacementTerm: 200,
  instructions: 1000,
  profileName: 100,
  styleNote: 2000,
  ruleTerm: 100,
  rulesPerList: 60,
} as const;

const manuscriptIdSchema = z.uuid("That manuscript could not be found.");
const findingIdSchema = z.uuid("That finding could not be found.");
const itemIdSchema = z.uuid("That page could not be found.");
const chapterIdSchema = z.uuid("That chapter could not be found.");

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

export const runDeterministicChecksSchema = z.object({ projectId: projectIdSchema });

export const REVIEW_KINDS = [
  "developmental",
  "consistency",
  "repetition",
  "tone",
  "point-of-view",
  "reading-level",
  "clarity",
  "flow",
  "copyedit",
  "custom",
] as const;

export const runAiReviewSchema = z.object({
  projectId: projectIdSchema,
  reviewType: z.enum(REVIEW_KINDS),
  /** Empty means the whole manuscript. */
  chapterIds: z.array(chapterIdSchema).max(60).optional(),
  instructions: z.string().trim().max(REVIEW_LIMITS.instructions).optional(),
});

export const updateFindingSchema = z.object({
  findingId: findingIdSchema,
  status: z.enum(["open", "accepted", "edited", "resolved", "dismissed"]),
});

/**
 * Applying a finding's suggestion to the chapter. The replacement is the
 * text the author confirmed — possibly edited from the suggestion — and
 * is bounded to the same order of size a suggestion may be.
 */
export const applyFindingSchema = z.object({
  findingId: findingIdSchema,
  replacement: z.string().min(1, "The replacement cannot be empty.").max(2400),
});

// ---------------------------------------------------------------------------
// Front and back matter
// ---------------------------------------------------------------------------

export const matterKindSchema = z.enum(["front", "back"]);

export const addMatterSchema = z.object({
  projectId: projectIdSchema,
  matter: matterKindSchema,
  itemType: z.string().trim().min(1).max(60),
});

export const updateMatterSchema = z.object({
  itemId: itemIdSchema,
  matter: matterKindSchema,
  title: z.string().trim().max(REVIEW_LIMITS.matterTitle).optional(),
  content: z.string().max(REVIEW_LIMITS.matterContent).optional(),
  isEnabled: z.boolean().optional(),
  includeInToc: z.boolean().optional(),
});

export const moveMatterSchema = z.object({
  itemId: itemIdSchema,
  matter: matterKindSchema,
  direction: z.enum(["up", "down"]),
});

export const deleteMatterSchema = z.object({
  itemId: itemIdSchema,
  matter: matterKindSchema,
});

// ---------------------------------------------------------------------------
// Style sheet
// ---------------------------------------------------------------------------

const termRuleSchema = z.object({
  preferred: z.string().trim().min(1).max(REVIEW_LIMITS.ruleTerm),
  instead_of: z.array(z.string().trim().min(1).max(REVIEW_LIMITS.ruleTerm)).max(10),
  note: z.string().trim().max(300).optional(),
});

const capitalizationRuleSchema = z.object({
  term: z.string().trim().min(1).max(REVIEW_LIMITS.ruleTerm),
  correct: z.string().trim().min(1).max(REVIEW_LIMITS.ruleTerm),
});

const acronymRuleSchema = z.object({
  acronym: z.string().trim().min(1).max(REVIEW_LIMITS.ruleTerm),
  expansion: z.string().trim().min(1).max(200),
  expand_on_first_use: z.boolean(),
});

export const styleSheetSchema = z.object({
  projectId: projectIdSchema,
  preferredTerms: z.array(termRuleSchema).max(REVIEW_LIMITS.rulesPerList).optional(),
  prohibitedTerms: z
    .array(z.string().trim().min(1).max(REVIEW_LIMITS.ruleTerm))
    .max(REVIEW_LIMITS.rulesPerList)
    .optional(),
  capitalizationRules: z
    .array(capitalizationRuleSchema)
    .max(REVIEW_LIMITS.rulesPerList)
    .optional(),
  hyphenationRules: z
    .array(capitalizationRuleSchema)
    .max(REVIEW_LIMITS.rulesPerList)
    .optional(),
  acronymRules: z.array(acronymRuleSchema).max(REVIEW_LIMITS.rulesPerList).optional(),
  numberStyle: z.enum(["spell-out-under-ten", "numerals", "mixed"]),
  pointOfView: z.enum(["first", "second", "third"]),
  contractionPreference: z.enum(["use", "avoid", "no-preference"]),
  headingStyle: z.enum(["title-case", "sentence-case"]),
  customRules: z.string().trim().max(REVIEW_LIMITS.styleNote).optional(),
});

// ---------------------------------------------------------------------------
// Find and replace
// ---------------------------------------------------------------------------

export const replacementOptionsSchema = z.object({
  search: z.string().min(2, "Search for at least 2 characters.").max(REVIEW_LIMITS.searchTerm),
  replacement: z.string().max(REVIEW_LIMITS.replacementTerm),
  caseSensitive: z.boolean(),
  wholeWord: z.boolean(),
});

export const previewReplacementSchema = replacementOptionsSchema.extend({
  projectId: projectIdSchema,
  includeFrontMatter: z.boolean().optional(),
  includeBackMatter: z.boolean().optional(),
});

/**
 * Applying a replacement.
 *
 * `chapterIds` is required and non-empty on purpose: the author confirms
 * a concrete list they saw in the preview, never a scope the server
 * re-derives. That is what stops a chapter which gained a match between
 * preview and apply from being changed without anyone seeing it.
 */
export const applyReplacementSchema = replacementOptionsSchema
  .extend({
    projectId: projectIdSchema,
    chapterIds: z.array(chapterIdSchema).max(200).default([]),
    frontMatterItemIds: z.array(itemIdSchema).max(50).default([]),
    backMatterItemIds: z.array(itemIdSchema).max(50).default([]),
    /** Proves the author saw a preview rather than posting blind. */
    confirmedOccurrences: z.number().int().min(1),
  })
  .refine(
    (data) =>
      data.chapterIds.length + data.frontMatterItemIds.length + data.backMatterItemIds.length >
      0,
    { message: "Choose at least one chapter or page." },
  );

// ---------------------------------------------------------------------------
// Format profiles
// ---------------------------------------------------------------------------

export const formatProfileSchema = z.object({
  projectId: projectIdSchema,
  profileName: z.string().trim().min(1).max(REVIEW_LIMITS.profileName),
  presetKey: z.string().trim().max(60).optional(),
  trimSize: z.enum([
    "ebook-reflowable",
    "5x8",
    "5.25x8",
    "5.5x8.5",
    "6x9",
    "7x10",
    "8.5x11",
    "a4",
    "custom",
  ]),
  // Points. Bounded so a typo cannot produce a page no printer accepts.
  pageWidth: z.number().min(216).max(1224).nullable(),
  pageHeight: z.number().min(216).max(1224).nullable(),
  topMargin: z.number().min(0).max(288),
  bottomMargin: z.number().min(0).max(288),
  insideMargin: z.number().min(0).max(288),
  outsideMargin: z.number().min(0).max(288),
  bodyFontFamily: z.string().trim().max(60),
  headingFontFamily: z.string().trim().max(60),
  bodyFontSize: z.number().min(6).max(24),
  lineHeight: z.number().min(1).max(3),
  paragraphSpacing: z.number().min(0).max(48),
  paragraphIndent: z.number().min(0).max(72),
  chapterStartStyle: z.enum(["continuous", "new-page", "new-right-page"]),
  chapterTitleAlignment: z.enum(["left", "center", "right"]),
  pageNumberPosition: z.enum(["none", "bottom-center", "bottom-outside", "top-outside"]),
  pageNumberStart: z.number().int().min(1).max(9999),
  /** Running-header text; null falls back to the book title. */
  headerStyle: z.string().trim().max(120).nullable().optional(),
  widowOrphanControl: z.boolean(),
  includeRunningHeaders: z.boolean(),
  includeTableOfContents: z.boolean(),
  includeHyperlinks: z.boolean(),
});

export const applyPresetSchema = z.object({
  projectId: projectIdSchema,
  presetKey: z.enum([
    "clean-ebook",
    "professional-guide",
    "workbook",
    "minimal-nonfiction",
    "standard-print-draft",
  ]),
});

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export const startExportSchema = z.object({
  projectId: projectIdSchema,
  type: z.enum(["docx", "pdf"]),
  /**
   * Never defaulted. An export is draft or final because the author said
   * so, not because a default decided for them.
   */
  mode: z.enum(["draft", "final"]),
  formatProfileId: z.uuid().nullish(),
});

export const exportIdSchema = z.object({ exportId: z.uuid("That export could not be found.") });

export const regenerateExportSchema = z.object({
  exportId: z.uuid("That export could not be found."),
});

export type ReplacementOptionsInput = z.infer<typeof replacementOptionsSchema>;
export type StyleSheetInput = z.infer<typeof styleSheetSchema>;
export type FormatProfileInput = z.infer<typeof formatProfileSchema>;
export { manuscriptIdSchema };
