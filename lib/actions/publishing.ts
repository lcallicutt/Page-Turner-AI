"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  authorCentralTasks,
  bookDescriptions,
  bookMetadata,
  categoryResearchItems,
  exportJobs,
  isbnDecisions,
  keywordCandidates,
  keywordSets,
  listingVerifications,
  publishingChecklistItems,
  publishingProfiles,
} from "@/db/schema";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { syncProjectProgress } from "@/lib/db/progress";
import { recordManuscriptActivity } from "@/lib/manuscript/service";
import { countWords, richTextToPlainText, sanitizeRichText } from "@/lib/manuscript/rich-text";
import {
  ensurePublishingProfile,
  findPublishingProfile,
  listingIsVerified,
  metadataIsComplete,
  recordPublishingEvent,
  seedChecklistForFormats,
} from "@/lib/publishing/publishing-service";
import { estimateEbookRoyalty, estimatePrintRoyalty } from "@/lib/publishing/pricing";
import {
  addKeywordSchema,
  createKeywordSetSchema,
  descriptionIdSchema,
  keywordSetStatusSchema,
  recordProofEventSchema,
  saveCategorySchema,
  saveDescriptionSchema,
  saveIsbnDecisionSchema,
  saveListingVerificationSchema,
  saveMetadataSchema,
  savePricingPlanSchema,
  selectExportSchema,
  selectFormatsSchema,
  startPublishingSchema,
  updateAuthorCentralTaskSchema,
  updateCategoryStatusSchema,
  updateChecklistItemSchema,
  updateKeywordSchema,
  updateProfileSchema,
  verifyFilesSchema,
} from "@/lib/validations/publishing";
import { pricingPlans } from "@/db/schema";
import {
  failure,
  fromZodError,
  logSafely,
  success,
  GENERIC_ERROR,
  NOT_FOUND_ERROR,
  type ActionResult,
} from "./action-result";

/**
 * Server actions for publishing preparation.
 *
 * Every one derives the user from the session, validates its input, and
 * writes with the owner's id in the WHERE clause. Completion state is
 * never accepted from a client — actions record what the author did, and
 * readiness is re-derived from rows by the service layer.
 */

const SIGN_IN = "You need to be signed in to do that.";

async function requireProfile(projectId: string, userId: string) {
  const project = await findOwnedProject(projectId, userId);
  if (!project) return null;
  const profile = await findPublishingProfile(projectId, userId);
  if (!profile) return null;
  return { project, profile };
}

const publishingPath = (projectId: string, page = "") =>
  `/dashboard/projects/${projectId}/publishing${page}`;

// ---------------------------------------------------------------------------
// Profile and formats
// ---------------------------------------------------------------------------

export async function startPublishingAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = startPublishingSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const profile = await ensurePublishingProfile(parsed.data.projectId, userId);
    if (!profile) return failure(NOT_FOUND_ERROR);
    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "publishing_started",
      "Started publishing preparation",
    );
    await syncProjectProgress(parsed.data.projectId, userId);
    revalidatePath(publishingPath(parsed.data.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.start", error);
    return failure(GENERIC_ERROR);
  }
}

export async function selectFormatsAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = selectFormatsSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);

    await getDb()
      .update(publishingProfiles)
      .set({ formats: parsed.data.formats, updatedAt: new Date() })
      .where(
        and(
          eq(publishingProfiles.id, loaded.profile.id),
          eq(publishingProfiles.userId, userId),
        ),
      );
    // Seeding is additive: a deselected format's completed work survives.
    await seedChecklistForFormats(parsed.data.projectId, userId, parsed.data.formats);

    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "publishing_format_selected",
      `Selected publishing format${parsed.data.formats.length === 1 ? "" : "s"}: ${parsed.data.formats.join(", ")}`,
    );
    await syncProjectProgress(parsed.data.projectId, userId);
    revalidatePath(publishingPath(parsed.data.projectId));
    revalidatePath(publishingPath(parsed.data.projectId, "/kdp-checklist"));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.formats", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateProfileAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const { projectId, plannedPublishDate, actualPublishDate, ...rest } = parsed.data;

    const goingLive =
      rest.publishingStatus === "live" && loaded.profile.publishingStatus !== "live";

    await getDb()
      .update(publishingProfiles)
      .set({
        ...rest,
        ...(plannedPublishDate !== undefined
          ? { plannedPublishDate: plannedPublishDate ? new Date(plannedPublishDate) : null }
          : {}),
        ...(actualPublishDate !== undefined
          ? { actualPublishDate: actualPublishDate ? new Date(actualPublishDate) : null }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(publishingProfiles.id, loaded.profile.id),
          eq(publishingProfiles.userId, userId),
        ),
      );

    if (goingLive) {
      await recordPublishingEvent({
        projectId,
        userId,
        eventType: "listing_live",
        title: "Listing marked live",
        externalUrl: rest.liveListingUrl ?? loaded.profile.liveListingUrl,
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "listing_live",
        "Marked the listing live",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(publishingPath(projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.profile", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

export async function saveMetadataAction(
  input: unknown,
): Promise<ActionResult<{ updatedAt: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveMetadataSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, baseUpdatedAt, publicationDate, ...fields } = parsed.data;

    const [existing] = await db
      .select()
      .from(bookMetadata)
      .where(and(eq(bookMetadata.projectId, projectId), eq(bookMetadata.userId, userId)))
      .limit(1);

    // Concurrency: the form carries the updatedAt it loaded. A newer save
    // from another tab rejects rather than being silently overwritten.
    if (existing && baseUpdatedAt && existing.updatedAt.toISOString() !== baseUpdatedAt) {
      return failure(
        "This metadata was saved elsewhere since you opened it. Reload to see the newer version.",
      );
    }

    const values = {
      ...fields,
      publicationDate: publicationDate ? new Date(publicationDate) : null,
      updatedAt: new Date(),
    };

    if (existing) {
      await db
        .update(bookMetadata)
        .set(values)
        .where(and(eq(bookMetadata.id, existing.id), eq(bookMetadata.userId, userId)));
    } else {
      await db.insert(bookMetadata).values({ projectId, userId, ...values });
    }

    const complete = metadataIsComplete({
      ...(existing ?? {}),
      ...values,
    } as never);
    await db
      .update(publishingProfiles)
      .set({
        metadataCompletedAt: complete ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(publishingProfiles.id, loaded.profile.id),
          eq(publishingProfiles.userId, userId),
        ),
      );
    if (complete) {
      await recordManuscriptActivity(
        projectId,
        userId,
        "publishing_metadata_completed",
        "Completed publishing metadata",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(publishingPath(projectId, "/metadata"));
    revalidatePath(publishingPath(projectId));
    // The fresh token lets the form update its own concurrency check
    // immediately, so a second save in the same session is not rejected
    // as though another tab had changed the row.
    return success({ updatedAt: values.updatedAt.toISOString() });
  } catch (error) {
    logSafely("publishing.metadata", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Descriptions
// ---------------------------------------------------------------------------

export async function saveDescriptionAction(
  input: unknown,
): Promise<ActionResult<{ descriptionId: string; versionNumber: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveDescriptionSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, descriptionType } = parsed.data;

    const content = sanitizeRichText(parsed.data.content, 12_000);
    const plain = richTextToPlainText(content);

    const row = await db.transaction(async (tx) => {
      const [latest] = await tx
        .select({ versionNumber: bookDescriptions.versionNumber })
        .from(bookDescriptions)
        .where(
          and(
            eq(bookDescriptions.projectId, projectId),
            eq(bookDescriptions.userId, userId),
            eq(bookDescriptions.descriptionType, descriptionType),
          ),
        )
        .orderBy(desc(bookDescriptions.versionNumber))
        .limit(1)
        .for("update");

      await tx
        .update(bookDescriptions)
        .set({ isCurrent: 0 })
        .where(
          and(
            eq(bookDescriptions.projectId, projectId),
            eq(bookDescriptions.userId, userId),
            eq(bookDescriptions.descriptionType, descriptionType),
          ),
        );

      const [inserted] = await tx
        .insert(bookDescriptions)
        .values({
          projectId,
          userId,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          descriptionType,
          content,
          plainTextContent: plain,
          characterCount: plain.length,
          wordCount: countWords(content),
          createdBy: "user",
          isCurrent: 1,
        })
        .returning({ id: bookDescriptions.id, versionNumber: bookDescriptions.versionNumber });
      return inserted;
    });

    revalidatePath(publishingPath(projectId, "/description"));
    return success({ descriptionId: row.id, versionNumber: row.versionNumber });
  } catch (error) {
    logSafely("publishing.description-save", error);
    return failure(GENERIC_ERROR);
  }
}

export async function approveDescriptionAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = descriptionIdSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [description] = await db
      .select()
      .from(bookDescriptions)
      .where(
        and(
          eq(bookDescriptions.id, parsed.data.descriptionId),
          eq(bookDescriptions.userId, userId),
        ),
      )
      .limit(1);
    if (!description) return failure(NOT_FOUND_ERROR);

    await db.transaction(async (tx) => {
      // One approved description per type; earlier approvals supersede.
      await tx
        .update(bookDescriptions)
        .set({ status: "superseded", updatedAt: new Date() })
        .where(
          and(
            eq(bookDescriptions.projectId, description.projectId),
            eq(bookDescriptions.userId, userId),
            eq(bookDescriptions.descriptionType, description.descriptionType),
            eq(bookDescriptions.status, "approved"),
            ne(bookDescriptions.id, description.id),
          ),
        );
      await tx
        .update(bookDescriptions)
        .set({ status: "approved", isCurrent: 1, updatedAt: new Date() })
        .where(
          and(eq(bookDescriptions.id, description.id), eq(bookDescriptions.userId, userId)),
        );
      await tx
        .update(bookDescriptions)
        .set({ isCurrent: 0 })
        .where(
          and(
            eq(bookDescriptions.projectId, description.projectId),
            eq(bookDescriptions.userId, userId),
            eq(bookDescriptions.descriptionType, description.descriptionType),
            ne(bookDescriptions.id, description.id),
          ),
        );
    });

    await recordManuscriptActivity(
      description.projectId,
      userId,
      "description_approved",
      "Approved a book description",
    );
    await syncProjectProgress(description.projectId, userId);
    revalidatePath(publishingPath(description.projectId, "/description"));
    revalidatePath(publishingPath(description.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.description-approve", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Keywords
// ---------------------------------------------------------------------------

export async function createKeywordSetAction(
  input: unknown,
): Promise<ActionResult<{ keywordSetId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = createKeywordSetSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const [row] = await getDb()
      .insert(keywordSets)
      .values({ ...parsed.data, userId })
      .returning({ id: keywordSets.id });
    revalidatePath(publishingPath(parsed.data.projectId, "/keywords"));
    return success({ keywordSetId: row.id });
  } catch (error) {
    logSafely("publishing.keyword-set", error);
    return failure(GENERIC_ERROR);
  }
}

export async function addKeywordAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = addKeywordSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [set] = await db
      .select()
      .from(keywordSets)
      .where(and(eq(keywordSets.id, parsed.data.keywordSetId), eq(keywordSets.userId, userId)))
      .limit(1);
    if (!set) return failure(NOT_FOUND_ERROR);

    // Deduplicate within the set, case-insensitively.
    const [dupe] = await db
      .select({ id: keywordCandidates.id })
      .from(keywordCandidates)
      .where(
        and(
          eq(keywordCandidates.keywordSetId, set.id),
          eq(keywordCandidates.userId, userId),
          sql`lower(${keywordCandidates.phrase}) = lower(${parsed.data.phrase})`,
        ),
      )
      .limit(1);
    if (dupe) return failure("That phrase is already in this set.");

    await db.insert(keywordCandidates).values({
      keywordSetId: set.id,
      projectId: set.projectId,
      userId,
      phrase: parsed.data.phrase,
      rationale: parsed.data.rationale ?? null,
      source: "user",
    });
    revalidatePath(publishingPath(set.projectId, "/keywords"));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.keyword-add", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateKeywordAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = updateKeywordSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const { candidateId, selected, ...rest } = parsed.data;
    const [row] = await db
      .update(keywordCandidates)
      .set({
        ...rest,
        ...(selected !== undefined ? { selected: selected ? 1 : 0 } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(keywordCandidates.id, candidateId), eq(keywordCandidates.userId, userId)))
      .returning({ projectId: keywordCandidates.projectId });
    if (!row) return failure(NOT_FOUND_ERROR);
    revalidatePath(publishingPath(row.projectId, "/keywords"));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.keyword-update", error);
    return failure(GENERIC_ERROR);
  }
}

export async function setKeywordSetStatusAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = keywordSetStatusSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [row] = await db
      .update(keywordSets)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(and(eq(keywordSets.id, parsed.data.keywordSetId), eq(keywordSets.userId, userId)))
      .returning({ projectId: keywordSets.projectId });
    if (!row) return failure(NOT_FOUND_ERROR);
    if (parsed.data.status === "selected") {
      await recordManuscriptActivity(
        row.projectId,
        userId,
        "keyword_set_selected",
        "Selected a keyword set",
      );
      await syncProjectProgress(row.projectId, userId);
    }
    revalidatePath(publishingPath(row.projectId, "/keywords"));
    revalidatePath(publishingPath(row.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.keyword-status", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function saveCategoryAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveCategorySchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, itemId, ...fields } = parsed.data;
    if (itemId) {
      const [row] = await db
        .update(categoryResearchItems)
        .set({ ...fields, updatedAt: new Date() })
        .where(
          and(eq(categoryResearchItems.id, itemId), eq(categoryResearchItems.userId, userId)),
        )
        .returning({ id: categoryResearchItems.id });
      if (!row) return failure(NOT_FOUND_ERROR);
    } else {
      await db.insert(categoryResearchItems).values({ projectId, userId, ...fields });
    }
    revalidatePath(publishingPath(projectId, "/categories"));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.category-save", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateCategoryStatusAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = updateCategoryStatusSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const { itemId, selected, markVerified, researchStatus } = parsed.data;
    const [row] = await db
      .update(categoryResearchItems)
      .set({
        ...(researchStatus ? { researchStatus } : {}),
        ...(selected !== undefined ? { selected: selected ? 1 : 0 } : {}),
        ...(markVerified ? { lastVerifiedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(categoryResearchItems.id, itemId), eq(categoryResearchItems.userId, userId)),
      )
      .returning({ projectId: categoryResearchItems.projectId });
    if (!row) return failure(NOT_FOUND_ERROR);
    if (researchStatus === "shortlisted" || selected) {
      await recordManuscriptActivity(
        row.projectId,
        userId,
        "categories_shortlisted",
        selected ? "Selected a category" : "Shortlisted a category",
      );
      await syncProjectProgress(row.projectId, userId);
    }
    revalidatePath(publishingPath(row.projectId, "/categories"));
    revalidatePath(publishingPath(row.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.category-status", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Pricing
// ---------------------------------------------------------------------------

export async function savePricingPlanAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = savePricingPlanSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, planId, ...fields } = parsed.data;

    // The estimate is computed server-side from the author's inputs — a
    // client-supplied royalty figure is never stored.
    const estimate =
      fields.format === "ebook"
        ? estimateEbookRoyalty({
            listPrice: fields.listPrice,
            royaltyRate: fields.estimatedRoyaltyRate,
            deliveryCost: fields.estimatedDeliveryCost ?? 0,
          })
        : estimatePrintRoyalty({
            listPrice: fields.listPrice,
            royaltyRate: fields.estimatedRoyaltyRate,
            printCost: fields.estimatedPrintCost ?? 0,
          });

    const values = {
      ...fields,
      estimatedRoyaltyAmount: estimate.estimatedRoyaltyAmount,
      calculationVersion: estimate.calculationVersion,
      assumptions: estimate.assumptions,
      updatedAt: new Date(),
    };

    if (planId) {
      const [row] = await db
        .update(pricingPlans)
        .set(values)
        .where(and(eq(pricingPlans.id, planId), eq(pricingPlans.userId, userId)))
        .returning({ id: pricingPlans.id });
      if (!row) return failure(NOT_FOUND_ERROR);
    } else {
      await db.insert(pricingPlans).values({ projectId, userId, ...values });
    }

    if (fields.status === "selected") {
      await recordManuscriptActivity(
        projectId,
        userId,
        "pricing_plan_selected",
        "Selected a pricing plan",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(publishingPath(projectId, "/pricing"));
    revalidatePath(publishingPath(projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.pricing", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// ISBN
// ---------------------------------------------------------------------------

export async function saveIsbnDecisionAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveIsbnDecisionSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, format, markVerified, ...fields } = parsed.data;

    const values = {
      ...fields,
      status: markVerified
        ? ("verified" as const)
        : fields.isbnOption !== "undecided"
          ? ("decided" as const)
          : ("draft" as const),
      ...(markVerified ? { verifiedAt: new Date() } : {}),
      updatedAt: new Date(),
    };

    const [existing] = await db
      .select({ id: isbnDecisions.id })
      .from(isbnDecisions)
      .where(
        and(
          eq(isbnDecisions.projectId, projectId),
          eq(isbnDecisions.userId, userId),
          eq(isbnDecisions.format, format),
        ),
      )
      .limit(1);
    if (existing) {
      await db
        .update(isbnDecisions)
        .set(values)
        .where(and(eq(isbnDecisions.id, existing.id), eq(isbnDecisions.userId, userId)));
    } else {
      await db.insert(isbnDecisions).values({ projectId, userId, format, ...values });
    }

    if (fields.isbnOption !== "undecided") {
      await recordManuscriptActivity(
        projectId,
        userId,
        "isbn_decision_recorded",
        `Recorded the ${format} ISBN decision`,
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(publishingPath(projectId, "/isbn"));
    revalidatePath(publishingPath(projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.isbn", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export async function selectExportAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = selectExportSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();

    // The export must be the author's own, from this project, completed,
    // and still holding its file.
    const [job] = await db
      .select()
      .from(exportJobs)
      .where(
        and(
          eq(exportJobs.id, parsed.data.exportId),
          eq(exportJobs.userId, userId),
          eq(exportJobs.projectId, parsed.data.projectId),
          eq(exportJobs.status, "completed"),
          eq(exportJobs.fileDeleted, false),
        ),
      )
      .limit(1);
    if (!job) return failure(NOT_FOUND_ERROR);

    await db
      .update(publishingProfiles)
      .set({ selectedExportId: job.id, updatedAt: new Date() })
      .where(
        and(
          eq(publishingProfiles.id, loaded.profile.id),
          eq(publishingProfiles.userId, userId),
        ),
      );
    await recordPublishingEvent({
      projectId: parsed.data.projectId,
      userId,
      eventType: "export_selected",
      title: `Selected ${job.fileName ?? "an export"} for upload`,
    });
    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "publishing_export_selected",
      `Selected an export for upload (${job.exportType.toUpperCase()}, ${job.exportMode})`,
    );
    await syncProjectProgress(parsed.data.projectId, userId);
    revalidatePath(publishingPath(parsed.data.projectId, "/files"));
    revalidatePath(publishingPath(parsed.data.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.select-export", error);
    return failure(GENERIC_ERROR);
  }
}

export async function verifyFilesAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = verifyFilesSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    await getDb()
      .update(publishingProfiles)
      .set({
        ...(parsed.data.target === "manuscript"
          ? { manuscriptVerifiedAt: new Date() }
          : { coverVerifiedAt: new Date() }),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(publishingProfiles.id, loaded.profile.id),
          eq(publishingProfiles.userId, userId),
        ),
      );
    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "file_readiness_verified",
      parsed.data.target === "manuscript"
        ? "Verified the manuscript file checklist"
        : "Verified the cover checklist",
    );
    await syncProjectProgress(parsed.data.projectId, userId);
    revalidatePath(publishingPath(parsed.data.projectId, "/files"));
    revalidatePath(publishingPath(parsed.data.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.verify-files", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

export async function updateChecklistItemAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = updateChecklistItemSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const { itemId, status, evidenceUrl, evidenceNote } = parsed.data;
    const [item] = await db
      .update(publishingChecklistItems)
      .set({
        status,
        ...(status === "completed" ? { completedAt: new Date() } : { completedAt: null }),
        ...(evidenceUrl !== undefined ? { evidenceUrl } : {}),
        ...(evidenceNote !== undefined ? { evidenceNote } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(publishingChecklistItems.id, itemId),
          eq(publishingChecklistItems.userId, userId),
        ),
      )
      .returning({
        projectId: publishingChecklistItems.projectId,
        section: publishingChecklistItems.section,
      });
    if (!item) return failure(NOT_FOUND_ERROR);

    // When the item's whole section just completed, say so once.
    if (status === "completed") {
      const [open] = await db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(publishingChecklistItems)
        .where(
          and(
            eq(publishingChecklistItems.projectId, item.projectId),
            eq(publishingChecklistItems.userId, userId),
            eq(publishingChecklistItems.section, item.section),
            sql`${publishingChecklistItems.status} not in ('completed', 'skipped')`,
          ),
        );
      if ((open?.count ?? 0) === 0) {
        await recordManuscriptActivity(
          item.projectId,
          userId,
          "checklist_section_completed",
          `Finished the "${item.section}" checklist section`,
        );
      }
    }
    await syncProjectProgress(item.projectId, userId);
    revalidatePath(publishingPath(item.projectId, "/kdp-checklist"));
    revalidatePath(publishingPath(item.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.checklist", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Proof and events
// ---------------------------------------------------------------------------

const EVENT_TITLES: Record<string, string> = {
  preview_reviewed: "Preview reviewed",
  proof_ordered: "Proof copy ordered",
  proof_received: "Proof copy received",
  corrections_required: "Corrections required",
  resubmitted: "Resubmitted after corrections",
  upload_started: "Upload started",
  upload_completed: "Upload completed",
  listing_live: "Listing live",
  listing_updated: "Listing updated",
};

const EVENT_ACTIVITY: Record<string, string> = {
  preview_reviewed: "preview_reviewed",
  proof_ordered: "proof_ordered",
  proof_received: "proof_received",
  corrections_required: "corrections_recorded",
  upload_completed: "upload_recorded",
  upload_started: "upload_recorded",
  listing_live: "listing_live",
};

export async function recordProofEventAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = recordProofEventSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);

    await recordPublishingEvent({
      projectId: parsed.data.projectId,
      userId,
      eventType: parsed.data.eventType,
      title: EVENT_TITLES[parsed.data.eventType] ?? parsed.data.eventType,
      description: parsed.data.description ?? null,
      externalUrl: parsed.data.externalUrl ?? null,
      eventDate: parsed.data.eventDate ? new Date(parsed.data.eventDate) : new Date(),
    });

    const activity = EVENT_ACTIVITY[parsed.data.eventType];
    if (activity) {
      await recordManuscriptActivity(
        parsed.data.projectId,
        userId,
        activity as never,
        EVENT_TITLES[parsed.data.eventType] ?? parsed.data.eventType,
      );
    }
    await syncProjectProgress(parsed.data.projectId, userId);
    revalidatePath(publishingPath(parsed.data.projectId, "/proof"));
    revalidatePath(publishingPath(parsed.data.projectId, "/history"));
    revalidatePath(publishingPath(parsed.data.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.event", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Listing verification
// ---------------------------------------------------------------------------

export async function saveListingVerificationAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveListingVerificationSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireProfile(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, marketplace, ...flags } = parsed.data;

    const values = {
      listingUrl: flags.listingUrl ?? null,
      asinOrIdentifier: flags.asinOrIdentifier ?? null,
      titleVerified: flags.titleVerified ? 1 : 0,
      subtitleVerified: flags.subtitleVerified ? 1 : 0,
      authorVerified: flags.authorVerified ? 1 : 0,
      descriptionVerified: flags.descriptionVerified ? 1 : 0,
      coverVerified: flags.coverVerified ? 1 : 0,
      priceVerified: flags.priceVerified ? 1 : 0,
      formatVerified: flags.formatVerified ? 1 : 0,
      categoriesVerified: flags.categoriesVerified ? 1 : 0,
      sampleVerified: flags.sampleVerified ? 1 : 0,
      notes: flags.notes ?? null,
      updatedAt: new Date(),
    };

    const [existing] = await db
      .select()
      .from(listingVerifications)
      .where(
        and(
          eq(listingVerifications.projectId, projectId),
          eq(listingVerifications.userId, userId),
          eq(listingVerifications.marketplace, marketplace),
        ),
      )
      .limit(1);

    const nowVerified = listingIsVerified({
      ...(existing ?? {}),
      ...values,
      verifiedAt: new Date(),
    } as never);

    if (existing) {
      await db
        .update(listingVerifications)
        .set({ ...values, verifiedAt: nowVerified ? new Date() : null })
        .where(
          and(
            eq(listingVerifications.id, existing.id),
            eq(listingVerifications.userId, userId),
          ),
        );
    } else {
      await db.insert(listingVerifications).values({
        projectId,
        userId,
        marketplace,
        ...values,
        verifiedAt: nowVerified ? new Date() : null,
      });
    }

    const wasVerified = listingIsVerified(existing ?? null);
    if (nowVerified && !wasVerified) {
      await recordPublishingEvent({
        projectId,
        userId,
        eventType: "listing_verified",
        title: "Live listing verified",
        externalUrl: flags.listingUrl ?? null,
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "listing_verified",
        "Verified the live listing",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(publishingPath(projectId, "/live-listing"));
    revalidatePath(publishingPath(projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.listing", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Author Central
// ---------------------------------------------------------------------------

export async function updateAuthorCentralTaskAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = updateAuthorCentralTaskSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const { taskId, status, notes, externalUrl } = parsed.data;
    const [task] = await db
      .update(authorCentralTasks)
      .set({
        status,
        ...(status === "completed" ? { completedAt: new Date() } : { completedAt: null }),
        ...(notes !== undefined ? { notes } : {}),
        ...(externalUrl !== undefined ? { externalUrl } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(authorCentralTasks.id, taskId), eq(authorCentralTasks.userId, userId)))
      .returning({ projectId: authorCentralTasks.projectId });
    if (!task) return failure(NOT_FOUND_ERROR);

    if (status === "completed") {
      const [open] = await db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(authorCentralTasks)
        .where(
          and(
            eq(authorCentralTasks.projectId, task.projectId),
            eq(authorCentralTasks.userId, userId),
            ne(authorCentralTasks.status, "completed"),
          ),
        );
      if ((open?.count ?? 0) === 0) {
        await recordPublishingEvent({
          projectId: task.projectId,
          userId,
          eventType: "author_central_completed",
          title: "Author Central checklist completed",
        });
        await recordManuscriptActivity(
          task.projectId,
          userId,
          "author_central_completed",
          "Completed the Author Central checklist",
        );
      }
    }
    await syncProjectProgress(task.projectId, userId);
    revalidatePath(publishingPath(task.projectId, "/author-central"));
    revalidatePath(publishingPath(task.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("publishing.author-central", error);
    return failure(GENERIC_ERROR);
  }
}
