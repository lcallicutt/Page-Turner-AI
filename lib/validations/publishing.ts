import { z } from "zod";
import { projectIdSchema } from "./project";

/**
 * Validation for publishing preparation.
 *
 * The standing rules, plus two specific to this phase: external URLs are
 * https-only and bounded (an author records links to Amazon pages, and a
 * javascript: URL must never survive into an href), and **no schema here
 * has a field that could carry a credential, tax ID, or bank detail** —
 * the account checklist tracks that a step was done, nothing more.
 */

export const PUBLISHING_LIMITS = {
  shortText: 200,
  mediumText: 600,
  longText: 2000,
  description: 6000,
  url: 500,
} as const;

const idSchema = z.uuid("That record could not be found.");

/** https-only, bounded, no embedded credentials. */
export const externalUrlSchema = z
  .string()
  .trim()
  .max(PUBLISHING_LIMITS.url)
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password;
      } catch {
        return false;
      }
    },
    { message: "Enter a full https:// link." },
  );

export const publishingFormatSchema = z.enum(["ebook", "paperback", "hardcover"]);

export const startPublishingSchema = z.object({ projectId: projectIdSchema });

export const selectFormatsSchema = z.object({
  projectId: projectIdSchema,
  formats: z.array(publishingFormatSchema).min(1, "Choose at least one format.").max(3),
});

/** Statuses the author may set by hand; the rest are derived or recorded via events. */
export const updateProfileSchema = z.object({
  projectId: projectIdSchema,
  primaryMarketplace: z.string().trim().min(1).max(60).optional(),
  plannedPublishDate: z.iso.date().nullable().optional(),
  actualPublishDate: z.iso.date().nullable().optional(),
  publishingStatus: z
    .enum(["preparing", "ready_for_upload", "uploaded", "in_review", "live", "update_needed"])
    .optional(),
  liveListingUrl: externalUrlSchema.nullable().optional(),
  authorCentralUrl: externalUrlSchema.nullable().optional(),
});

const contributorSchema = z.object({
  role: z.enum([
    "author",
    "editor",
    "illustrator",
    "translator",
    "foreword",
    "photographer",
    "other",
  ]),
  name: z.string().trim().min(1).max(120),
});

export const saveMetadataSchema = z
  .object({
    projectId: projectIdSchema,
    language: z.string().trim().min(1).max(60),
    bookTitle: z.string().trim().max(PUBLISHING_LIMITS.shortText).nullable(),
    subtitle: z.string().trim().max(PUBLISHING_LIMITS.shortText).nullable(),
    seriesName: z.string().trim().max(PUBLISHING_LIMITS.shortText).nullable(),
    seriesNumber: z.number().int().min(1).max(999).nullable(),
    editionNumber: z.number().int().min(1).max(99).nullable(),
    authorName: z.string().trim().max(120).nullable(),
    contributors: z.array(contributorSchema).max(10),
    publisherName: z.string().trim().max(PUBLISHING_LIMITS.shortText).nullable(),
    imprintName: z.string().trim().max(PUBLISHING_LIMITS.shortText).nullable(),
    publicationDate: z.iso.date().nullable(),
    primaryAudience: z.string().trim().max(PUBLISHING_LIMITS.mediumText).nullable(),
    minimumReaderAge: z.number().int().min(0).max(120).nullable(),
    maximumReaderAge: z.number().int().min(0).max(120).nullable(),
    adultContentFlag: z.boolean(),
    publicDomainFlag: z.boolean(),
    aiContentDisclosureNotes: z.string().trim().max(PUBLISHING_LIMITS.longText).nullable(),
    metadataNotes: z.string().trim().max(PUBLISHING_LIMITS.longText).nullable(),
    /** Concurrency token: the updatedAt the form loaded, as ISO text. */
    baseUpdatedAt: z.string().nullable(),
  })
  .refine(
    (data) =>
      data.minimumReaderAge === null ||
      data.maximumReaderAge === null ||
      data.minimumReaderAge <= data.maximumReaderAge,
    { message: "The minimum reader age cannot exceed the maximum." },
  );

export const saveDescriptionSchema = z.object({
  projectId: projectIdSchema,
  descriptionType: z.enum(["ebook", "paperback", "short", "long", "retailer", "custom"]),
  content: z.string().trim().min(1).max(PUBLISHING_LIMITS.description),
});

export const descriptionIdSchema = z.object({ descriptionId: idSchema });

export const createKeywordSetSchema = z.object({
  projectId: projectIdSchema,
  setName: z.string().trim().min(1).max(100),
  format: publishingFormatSchema,
  marketplace: z.string().trim().min(1).max(60),
});

export const addKeywordSchema = z.object({
  keywordSetId: idSchema,
  phrase: z.string().trim().min(2).max(120),
  rationale: z.string().trim().max(PUBLISHING_LIMITS.mediumText).optional(),
});

export const updateKeywordSchema = z.object({
  candidateId: idSchema,
  phrase: z.string().trim().min(2).max(120).optional(),
  selected: z.boolean().optional(),
  rationale: z.string().trim().max(PUBLISHING_LIMITS.mediumText).optional(),
  competitionNotes: z.string().trim().max(PUBLISHING_LIMITS.mediumText).optional(),
});

export const keywordSetStatusSchema = z.object({
  keywordSetId: idSchema,
  status: z.enum(["draft", "reviewed", "selected", "archived"]),
});

export const saveCategorySchema = z.object({
  projectId: projectIdSchema,
  itemId: idSchema.optional(),
  marketplace: z.string().trim().min(1).max(60),
  format: publishingFormatSchema,
  categoryPath: z.string().trim().min(3).max(300),
  categoryIdentifier: z.string().trim().max(120).nullable().optional(),
  sourceUrl: externalUrlSchema.nullable().optional(),
  rationale: z.string().trim().max(PUBLISHING_LIMITS.mediumText).nullable().optional(),
  comparableTitles: z.string().trim().max(PUBLISHING_LIMITS.mediumText).nullable().optional(),
  fitNotes: z.string().trim().max(PUBLISHING_LIMITS.mediumText).nullable().optional(),
});

export const updateCategoryStatusSchema = z.object({
  itemId: idSchema,
  researchStatus: z
    .enum(["idea", "researched", "shortlisted", "selected", "unavailable", "outdated"])
    .optional(),
  selected: z.boolean().optional(),
  /** True marks the item verified now, by the author. */
  markVerified: z.boolean().optional(),
});

export const savePricingPlanSchema = z.object({
  projectId: projectIdSchema,
  planId: idSchema.optional(),
  planName: z.string().trim().min(1).max(100),
  format: publishingFormatSchema,
  marketplace: z.string().trim().min(1).max(60),
  currency: z.string().trim().length(3),
  listPrice: z.number().min(0).max(10_000),
  /** 0-1. Entered from KDP's current terms; never assumed by the product. */
  estimatedRoyaltyRate: z.number().min(0).max(1),
  estimatedDeliveryCost: z.number().min(0).max(100).nullable(),
  estimatedPrintCost: z.number().min(0).max(1000).nullable(),
  minimumPriceReference: z.number().min(0).max(10_000).nullable(),
  maximumPriceReference: z.number().min(0).max(10_000).nullable(),
  status: z.enum(["draft", "reviewed", "selected", "outdated"]),
});

export const saveIsbnDecisionSchema = z.object({
  projectId: projectIdSchema,
  format: publishingFormatSchema,
  isbnOption: z.enum(["not_required", "free_platform_isbn", "own_isbn", "undecided"]),
  isbnValue: z
    .string()
    .trim()
    .regex(/^[0-9][0-9-]{8,15}[0-9X]$/, "That does not look like an ISBN.")
    .nullable()
    .optional(),
  provider: z.string().trim().max(PUBLISHING_LIMITS.shortText).nullable().optional(),
  ownershipName: z.string().trim().max(120).nullable().optional(),
  decisionNotes: z.string().trim().max(PUBLISHING_LIMITS.longText).nullable().optional(),
  /** The author confirming the value against their own records. */
  markVerified: z.boolean().optional(),
});

export const selectExportSchema = z.object({
  projectId: projectIdSchema,
  exportId: idSchema,
});

export const verifyFilesSchema = z.object({
  projectId: projectIdSchema,
  target: z.enum(["manuscript", "cover"]),
});

export const updateChecklistItemSchema = z.object({
  itemId: idSchema,
  status: z.enum([
    "not_started",
    "in_progress",
    "completed",
    "skipped",
    "blocked",
    "needs_recheck",
  ]),
  evidenceUrl: externalUrlSchema.nullable().optional(),
  evidenceNote: z.string().trim().max(PUBLISHING_LIMITS.longText).nullable().optional(),
});

export const recordProofEventSchema = z.object({
  projectId: projectIdSchema,
  eventType: z.enum([
    "preview_reviewed",
    "proof_ordered",
    "proof_received",
    "corrections_required",
    "resubmitted",
    "upload_started",
    "upload_completed",
    "listing_live",
    "listing_updated",
  ]),
  eventDate: z.iso.date().optional(),
  description: z.string().trim().max(PUBLISHING_LIMITS.longText).optional(),
  externalUrl: externalUrlSchema.nullable().optional(),
});

export const saveListingVerificationSchema = z.object({
  projectId: projectIdSchema,
  marketplace: z.string().trim().min(1).max(60),
  listingUrl: externalUrlSchema.nullable().optional(),
  asinOrIdentifier: z.string().trim().max(40).nullable().optional(),
  titleVerified: z.boolean(),
  subtitleVerified: z.boolean(),
  authorVerified: z.boolean(),
  descriptionVerified: z.boolean(),
  coverVerified: z.boolean(),
  priceVerified: z.boolean(),
  formatVerified: z.boolean(),
  categoriesVerified: z.boolean(),
  sampleVerified: z.boolean(),
  notes: z.string().trim().max(PUBLISHING_LIMITS.longText).nullable().optional(),
});

export const updateAuthorCentralTaskSchema = z.object({
  taskId: idSchema,
  status: z.enum([
    "not_started",
    "in_progress",
    "completed",
    "skipped",
    "blocked",
    "needs_recheck",
  ]),
  notes: z.string().trim().max(PUBLISHING_LIMITS.longText).nullable().optional(),
  externalUrl: externalUrlSchema.nullable().optional(),
});

/** The AI route's body: one tool per request, everything bounded. */
export const publishingAiSchema = z.object({
  projectId: projectIdSchema,
  tool: z.enum([
    "description",
    "description-revision",
    "keywords",
    "category-directions",
    "metadata-review",
    "readiness-summary",
  ]),
  tonePreference: z.string().trim().max(120).optional(),
  revisionInstruction: z.string().trim().max(PUBLISHING_LIMITS.mediumText).optional(),
  descriptionId: idSchema.optional(),
  keywordSetId: idSchema.optional(),
});

export type SaveMetadataInput = z.infer<typeof saveMetadataSchema>;
