import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  authorCentralTasks,
  bookDescriptions,
  bookMetadata,
  categoryResearchItems,
  exportJobs,
  isbnDecisions,
  keywordSets,
  listingVerifications,
  pricingPlans,
  publishingChecklistItems,
  publishingEvents,
  publishingProfiles,
  type BookMetadata,
  type ListingVerification,
  type PublishingEvent,
  type PublishingFormat,
  type PublishingProfile,
} from "@/db/schema";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { countFindings } from "@/lib/manuscript/findings-service";
import { assembleManuscript } from "@/lib/manuscript/assemble-manuscript";
import { AUTHOR_CENTRAL_DEFINITIONS, checklistForFormats } from "./checklist-definitions";
import { seedRequirementReferences } from "./requirements/requirement-service";
import {
  EMPTY_PUBLISHING_PROGRESS,
  isPublishedAndVerified,
  isReadyForUpload,
  type PublishingProgressState,
  type ReadinessIssue,
} from "./readiness";

/**
 * The publishing workspace's data layer.
 *
 * Every readiness figure the UI shows is derived here from stored rows —
 * a client never supplies a completion state, a readiness score, or a
 * publication status the server did not compute or the author did not
 * explicitly record.
 */

/** Entry requires a manuscript and at least one successful export. */
export async function checkPublishingEntry(
  projectId: string,
  userId: string,
): Promise<{ eligible: boolean; hasManuscript: boolean; hasExport: boolean }> {
  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) return { eligible: false, hasManuscript: false, hasExport: false };
  const db = getDb();
  const [row] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(exportJobs)
    .where(
      and(
        eq(exportJobs.projectId, projectId),
        eq(exportJobs.userId, userId),
        eq(exportJobs.status, "completed"),
      ),
    );
  const hasExport = (row?.count ?? 0) > 0;
  return { eligible: hasExport, hasManuscript: true, hasExport };
}

export async function findPublishingProfile(
  projectId: string,
  userId: string,
): Promise<PublishingProfile | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(publishingProfiles)
    .where(
      and(eq(publishingProfiles.projectId, projectId), eq(publishingProfiles.userId, userId)),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Create the publishing workspace on first entry: the profile, the
 * Author Central tasks, and the requirement seeds. Idempotent — a second
 * call returns the existing profile untouched. Checklist items are
 * seeded separately when formats are chosen, because the checklist is
 * format-dependent and seeding it before the choice would show a
 * paperback author ebook tasks.
 */
export async function ensurePublishingProfile(
  projectId: string,
  userId: string,
): Promise<PublishingProfile | null> {
  const project = await findOwnedProject(projectId, userId);
  if (!project) return null;

  const existing = await findPublishingProfile(projectId, userId);
  if (existing) return existing;

  const db = getDb();
  await seedRequirementReferences();

  const profile = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(publishingProfiles)
      .values({ projectId, userId, publishingStatus: "preparing" })
      .onConflictDoNothing()
      .returning();
    if (!row) return null;

    await tx.insert(authorCentralTasks).values(
      AUTHOR_CENTRAL_DEFINITIONS.map((task, index) => ({
        projectId,
        userId,
        taskKey: task.key,
        title: task.title,
        sortOrder: index,
      })),
    );
    await tx.insert(publishingEvents).values({
      projectId,
      userId,
      eventType: "preparation_started",
      eventDate: new Date(),
      title: "Publishing preparation started",
    });
    return row;
  });

  return profile ?? (await findPublishingProfile(projectId, userId));
}

/**
 * (Re)seed checklist items for the selected formats.
 *
 * Additive: choosing a new format adds its items; deselecting leaves
 * completed work in place rather than deleting the author's history.
 * Items keyed identically are never duplicated.
 */
export async function seedChecklistForFormats(
  projectId: string,
  userId: string,
  formats: PublishingFormat[],
): Promise<number> {
  const db = getDb();
  const definitions = checklistForFormats(formats);
  const existing = await db
    .select({ checklistKey: publishingChecklistItems.checklistKey })
    .from(publishingChecklistItems)
    .where(
      and(
        eq(publishingChecklistItems.projectId, projectId),
        eq(publishingChecklistItems.userId, userId),
      ),
    );
  const present = new Set(existing.map((row) => row.checklistKey));
  const missing = definitions.filter((definition) => !present.has(definition.key));
  if (missing.length === 0) return 0;

  await db.insert(publishingChecklistItems).values(
    missing.map((definition, index) => ({
      projectId,
      userId,
      checklistKey: definition.key,
      section: definition.section,
      title: definition.title,
      description: definition.description ?? null,
      format: definition.format,
      requiredLevel: definition.requiredLevel,
      sortOrder: present.size + index,
    })),
  );
  return missing.length;
}

export async function recordPublishingEvent(params: {
  projectId: string;
  userId: string;
  eventType: PublishingEvent["eventType"];
  title: string;
  description?: string | null;
  externalUrl?: string | null;
  eventDate?: Date;
}): Promise<void> {
  const db = getDb();
  await db.insert(publishingEvents).values({
    projectId: params.projectId,
    userId: params.userId,
    eventType: params.eventType,
    eventDate: params.eventDate ?? new Date(),
    title: params.title,
    description: params.description ?? null,
    externalUrl: params.externalUrl ?? null,
  });
}

export async function listPublishingEvents(
  projectId: string,
  userId: string,
  limit = 100,
): Promise<PublishingEvent[]> {
  const db = getDb();
  return db
    .select()
    .from(publishingEvents)
    .where(and(eq(publishingEvents.projectId, projectId), eq(publishingEvents.userId, userId)))
    .orderBy(desc(publishingEvents.eventDate))
    .limit(limit);
}

/** Whether metadata is complete enough to publish against. Deterministic. */
export function metadataIsComplete(metadata: BookMetadata | null): boolean {
  return Boolean(
    metadata &&
    metadata.bookTitle?.trim() &&
    metadata.authorName?.trim() &&
    metadata.language?.trim(),
  );
}

/** The core listing checks that make a verification count. */
export function listingIsVerified(row: ListingVerification | null): boolean {
  return Boolean(
    row &&
    row.verifiedAt &&
    row.titleVerified &&
    row.authorVerified &&
    row.coverVerified &&
    row.priceVerified &&
    row.descriptionVerified,
  );
}

/**
 * Derive every publishing flag from stored rows — the single source the
 * readiness model, the dashboards, and the progress sync all read.
 */
export async function derivePublishingState(
  projectId: string,
  userId: string,
  options: { withIssues?: boolean } = {},
): Promise<{
  state: PublishingProgressState;
  profile: PublishingProfile | null;
  issues: ReadinessIssue[];
  readyForUpload: boolean;
  publishedVerified: boolean;
  /** Open blocking manuscript findings — always computed, on every call path. */
  blockingFindingsCount: number;
}> {
  const profile = await findPublishingProfile(projectId, userId);
  if (!profile) {
    return {
      state: EMPTY_PUBLISHING_PROGRESS,
      profile: null,
      issues: [],
      readyForUpload: false,
      publishedVerified: false,
      blockingFindingsCount: 0,
    };
  }

  const db = getDb();
  const base = `/dashboard/projects/${projectId}`;

  const [metadataRow] = await db
    .select()
    .from(bookMetadata)
    .where(and(eq(bookMetadata.projectId, projectId), eq(bookMetadata.userId, userId)))
    .limit(1);

  const [approvedDescription] = await db
    .select({ id: bookDescriptions.id })
    .from(bookDescriptions)
    .where(
      and(
        eq(bookDescriptions.projectId, projectId),
        eq(bookDescriptions.userId, userId),
        eq(bookDescriptions.status, "approved"),
      ),
    )
    .limit(1);

  const [selectedKeywords] = await db
    .select({ id: keywordSets.id })
    .from(keywordSets)
    .where(
      and(
        eq(keywordSets.projectId, projectId),
        eq(keywordSets.userId, userId),
        eq(keywordSets.status, "selected"),
      ),
    )
    .limit(1);

  const [selectedCategory] = await db
    .select({ id: categoryResearchItems.id })
    .from(categoryResearchItems)
    .where(
      and(
        eq(categoryResearchItems.projectId, projectId),
        eq(categoryResearchItems.userId, userId),
        eq(categoryResearchItems.selected, 1),
      ),
    )
    .limit(1);

  const [reviewedPricing] = await db
    .select({ id: pricingPlans.id, status: pricingPlans.status })
    .from(pricingPlans)
    .where(
      and(
        eq(pricingPlans.projectId, projectId),
        eq(pricingPlans.userId, userId),
        sql`${pricingPlans.status} in ('reviewed', 'selected')`,
      ),
    )
    .limit(1);

  // Hardcover is future support with no ISBN workflow or checklist items
  // of its own yet — it must never create an ISBN requirement nothing can
  // satisfy. Only paperback has a real ISBN decision UI.
  const printFormats = profile.formats.filter((format) => format === "paperback");
  const decisions = await db
    .select()
    .from(isbnDecisions)
    .where(and(eq(isbnDecisions.projectId, projectId), eq(isbnDecisions.userId, userId)));
  // Every selected print format needs a real decision. Ebook-only (and
  // hardcover-only) books count as decided by default: no decision is
  // required of them.
  const isbnDecided =
    printFormats.length === 0
      ? profile.formats.length > 0
      : printFormats.every((format) =>
          decisions.some(
            (decision) => decision.format === format && decision.isbnOption !== "undecided",
          ),
        );

  // Required checklist items for the *currently selected* formats only —
  // deselecting a format must not leave its historical required items
  // blocking completion forever. Completed rows for a deselected format
  // are preserved in the database (seeding is additive, never deletes),
  // so re-selecting it makes them applicable again with their prior
  // status intact. Shared ("all") items are always applicable.
  const allChecklistItems = await db
    .select()
    .from(publishingChecklistItems)
    .where(
      and(
        eq(publishingChecklistItems.projectId, projectId),
        eq(publishingChecklistItems.userId, userId),
      ),
    );
  const checklistItems = allChecklistItems.filter(
    (item) =>
      item.format === "all" || profile.formats.includes(item.format as PublishingFormat),
  );
  const requiredItems = checklistItems.filter((item) => item.requiredLevel === "required");
  const checklistComplete =
    checklistItems.length > 0 &&
    requiredItems.length > 0 &&
    requiredItems.every((item) => item.status === "completed");

  const events = await db
    .select({ eventType: publishingEvents.eventType })
    .from(publishingEvents)
    .where(and(eq(publishingEvents.projectId, projectId), eq(publishingEvents.userId, userId)));
  const proofReviewed = events.some(
    (event) => event.eventType === "preview_reviewed" || event.eventType === "proof_received",
  );

  const [listing] = await db
    .select()
    .from(listingVerifications)
    .where(
      and(
        eq(listingVerifications.projectId, projectId),
        eq(listingVerifications.userId, userId),
      ),
    )
    .limit(1);

  const acTasks = await db
    .select({ status: authorCentralTasks.status })
    .from(authorCentralTasks)
    .where(
      and(eq(authorCentralTasks.projectId, projectId), eq(authorCentralTasks.userId, userId)),
    );
  const authorCentralComplete =
    acTasks.length > 0 && acTasks.every((task) => task.status === "completed");

  // The selected export must exist, be completed, and be final for the
  // "final export" flag; a draft selection is progress with a warning.
  let selectedExport: { exportMode: string; manuscriptChecksum: string | null } | null = null;
  if (profile.selectedExportId) {
    const [job] = await db
      .select({
        exportMode: exportJobs.exportMode,
        manuscriptChecksum: exportJobs.manuscriptChecksum,
        status: exportJobs.status,
        fileDeleted: exportJobs.fileDeleted,
      })
      .from(exportJobs)
      .where(and(eq(exportJobs.id, profile.selectedExportId), eq(exportJobs.userId, userId)))
      .limit(1);
    if (job && job.status === "completed" && !job.fileDeleted) selectedExport = job;
  }

  const state: PublishingProgressState = {
    formatSelected: profile.formats.length > 0,
    finalExportSelected: selectedExport !== null && selectedExport.exportMode === "final",
    metadataComplete: metadataIsComplete(metadataRow ?? null),
    descriptionApproved: Boolean(approvedDescription),
    keywordsSelected: Boolean(selectedKeywords),
    categoriesSelected: Boolean(selectedCategory),
    pricingReviewed: Boolean(reviewedPricing),
    isbnDecided,
    filesVerified: Boolean(profile.manuscriptVerifiedAt && profile.coverVerifiedAt),
    checklistComplete,
    proofReviewed,
    listingVerified: listingIsVerified(listing ?? null),
    authorCentralComplete,
  };

  // Blocking manuscript findings gate `readyForUpload` on every call path,
  // including the frequent progress sync (`withIssues: false`). This is a
  // cheap count query — no manuscript assembly — so it always runs; only
  // the AI-output schema forbids `severity: "blocking"` on findings the AI
  // itself produced (Phase 5), so this can never be tripped by AI output
  // alone.
  const manuscript = await findManuscript(projectId, userId);
  const blockingFindingsCount = manuscript
    ? (await countFindings(manuscript.id, userId)).blocking
    : 0;

  // Warnings, from stored facts. None of these block the workspace.
  // Skipped for the frequent progress sync (`withIssues: false`), because
  // the staleness check assembles the manuscript and progress needs only
  // the flags.
  const issues: ReadinessIssue[] = [];
  if (options.withIssues !== false) {
    if (selectedExport === null) {
      issues.push({
        severity: "warning",
        message: "No export is selected for upload yet.",
        href: `${base}/publishing/files`,
      });
    } else if (selectedExport.exportMode !== "final") {
      issues.push({
        severity: "warning",
        message:
          "The selected export is a draft. Generate and select a final export before uploading.",
        href: `${base}/publishing/files`,
      });
    }

    if (manuscript && selectedExport?.manuscriptChecksum) {
      const assembled = await assembleManuscript(projectId, userId);
      if (
        assembled &&
        assembled.document.metadata.checksum !== selectedExport.manuscriptChecksum
      ) {
        issues.push({
          severity: "warning",
          message: "The manuscript has changed since the selected export was generated.",
          href: `${base}/exports/new`,
        });
      }
    }
    if (blockingFindingsCount > 0) {
      issues.push({
        severity: "blocking",
        message: `${blockingFindingsCount} blocking manuscript issue${blockingFindingsCount === 1 ? "" : "s"} remain open.`,
        href: `${base}/manuscript/findings`,
      });
    }
    if (!state.metadataComplete) {
      issues.push({
        severity: "warning",
        message: "Book metadata is incomplete.",
        href: `${base}/publishing/metadata`,
      });
    }
    if (!profile.coverVerifiedAt) {
      issues.push({
        severity: "warning",
        message: "The cover has not been verified against its checklist.",
        href: `${base}/publishing/files`,
      });
    }
  }

  return {
    state,
    profile,
    issues,
    readyForUpload:
      isReadyForUpload(state, { printSelected: printFormats.length > 0 }) &&
      blockingFindingsCount === 0,
    publishedVerified: isPublishedAndVerified(state),
    blockingFindingsCount,
  };
}
