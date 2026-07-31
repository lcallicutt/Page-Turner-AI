import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  exportJobs,
  exportValidations,
  formatProfiles,
  manuscriptDocuments,
  manuscriptFindings,
  manuscripts,
  projects,
  type ExportJob,
  type FormatProfile,
} from "@/db/schema";
import { assembleManuscript } from "@/lib/manuscript/assemble-manuscript";
import type { AssembledDocument } from "@/lib/manuscript/document-types";
import { recordManuscriptActivity } from "@/lib/manuscript/service";
import { computeFileChecksum } from "@/lib/manuscript/checksums";
import { defaultPresetSettings } from "./format-presets";
import {
  buildExportFileName,
  buildStorageKey,
  mimeTypeFor,
  type ExportFileType,
} from "./file-naming";
import { getExportStorage } from "./storage";
import { renderDocx } from "./renderers/docx-renderer";
import { renderPdf } from "./renderers/pdf-renderer";
import {
  canProceed,
  summaryText,
  validateAfterExport,
  validateBeforeExport,
  type ValidationCheck,
} from "./export-validation";

/**
 * The export pipeline.
 *
 * Ordering is the design. The job row is created *before* rendering, so a
 * crash mid-render leaves a `failed` row rather than nothing; the file is
 * stored *before* the row is marked complete, so a `completed` row always
 * has a file behind it; and the snapshot is written *before* the file, so
 * every export can say exactly which manuscript state it came from.
 *
 * Nothing here overwrites anything. Regenerating produces a new row and a
 * new file, and the previous export stays downloadable — an author who
 * sent a file to a proofreader last week must still be able to fetch the
 * file the proofreader read.
 */

export type ExportMode = "draft" | "final";

export interface StartExportInput {
  projectId: string;
  userId: string;
  type: Extract<ExportFileType, "docx" | "pdf">;
  mode: ExportMode;
  formatProfileId?: string | null;
}

export type ExportOutcome =
  | { kind: "not-found" }
  | { kind: "no-manuscript" }
  | { kind: "blocked"; exportId: string; checks: ValidationCheck[]; summary: string }
  | { kind: "failed"; exportId: string; errorCode: string; message: string }
  | { kind: "completed"; exportId: string; fileName: string; size: number; warnings: number };

/** Safe messages. A library or storage error never reaches the browser. */
const ERROR_MESSAGES: Record<string, string> = {
  "render-failed": "The file could not be generated. Please try again.",
  "storage-failed": "The file was generated but could not be saved. Please try again.",
  "validation-failed": "The generated file did not pass its checks and was not saved.",
  unknown: "Something went wrong while exporting. Please try again.",
};

export async function runExport(input: StartExportInput): Promise<ExportOutcome> {
  const db = getDb();

  // --- 1. Ownership -----------------------------------------------------
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, input.projectId), eq(projects.userId, input.userId)))
    .limit(1);
  if (!project) return { kind: "not-found" };

  const [manuscript] = await db
    .select()
    .from(manuscripts)
    .where(
      and(eq(manuscripts.projectId, input.projectId), eq(manuscripts.userId, input.userId)),
    )
    .limit(1);
  if (!manuscript) return { kind: "no-manuscript" };

  // --- 2. Assemble ------------------------------------------------------
  const assembled = await assembleManuscript(input.projectId, input.userId);
  if (!assembled) return { kind: "not-found" };

  const profile = await resolveProfile(input.userId, input.projectId, input.formatProfileId);

  const [{ blocking }] = await db
    .select({ blocking: sql<number>`count(*)`.mapWith(Number) })
    .from(manuscriptFindings)
    .where(
      and(
        eq(manuscriptFindings.manuscriptId, manuscript.id),
        eq(manuscriptFindings.userId, input.userId),
        eq(manuscriptFindings.status, "open"),
        eq(manuscriptFindings.severity, "blocking"),
      ),
    );

  // --- 3. Snapshot ------------------------------------------------------
  // Written before the file so the export can always name the state it
  // came from, even if rendering fails.
  const documentId = await saveSnapshot(
    manuscript.id,
    input.projectId,
    input.userId,
    assembled.document,
    assembled.plainText,
  );

  const fileName = buildExportFileName({
    title: assembled.document.metadata.title,
    type: input.type,
    isDraft: input.mode === "draft",
  });

  // --- 4. Job row -------------------------------------------------------
  const [job] = await db
    .insert(exportJobs)
    .values({
      manuscriptId: manuscript.id,
      projectId: input.projectId,
      userId: input.userId,
      exportType: input.type,
      exportMode: input.mode,
      status: "processing",
      formatProfileId: profile.id ?? null,
      formatProfileName: profile.profileName,
      manuscriptDocumentId: documentId,
      manuscriptChecksum: assembled.document.metadata.checksum,
      fileName,
      startedAt: new Date(),
    })
    .returning({ id: exportJobs.id });

  // --- 5. Pre-export validation ----------------------------------------
  const pre = validateBeforeExport({
    document: assembled.document,
    assemblyIssues: assembled.issues,
    profile,
    blockingFindingCount: blocking,
    mode: input.mode,
  });
  await recordChecks(job.id, manuscript.id, input.projectId, input.userId, pre.checks);

  if (!canProceed(pre, input.mode)) {
    await db
      .update(exportJobs)
      .set({
        status: "failed",
        validationStatus: pre.status === "failed" ? "failed" : "warnings",
        validationSummary: summaryText(pre),
        errorCode: "pre-validation",
        errorMessageSafe:
          input.mode === "final"
            ? "This manuscript is not ready for a final export yet."
            : "This manuscript cannot be exported yet.",
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(exportJobs.id, job.id), eq(exportJobs.userId, input.userId)));
    return {
      kind: "blocked",
      exportId: job.id,
      checks: pre.checks.filter((c) => !c.passed),
      summary: summaryText(pre),
    };
  }

  // --- 6. Render --------------------------------------------------------
  let bytes: Buffer;
  let pageCount: number | undefined;
  let emptySections: string[] = [];
  try {
    if (input.type === "docx") {
      const result = await renderDocx(assembled.document, profile);
      bytes = result.buffer;
      emptySections = result.emptySections;
    } else {
      const result = await renderPdf(assembled.document, profile);
      bytes = result.buffer;
      pageCount = result.pageCount;
    }
  } catch (error) {
    return failJob(job.id, input.userId, "render-failed", error);
  }

  // --- 7. Post-export validation ---------------------------------------
  const checksum = computeFileChecksum(bytes);
  const post = validateAfterExport({
    bytes,
    type: input.type,
    document: assembled.document,
    pageCount,
    emptySections,
    checksum,
  });
  await recordChecks(job.id, manuscript.id, input.projectId, input.userId, post.checks);

  // A file that fails its own checks is never stored. Handing an author a
  // download link to a truncated PDF is worse than telling them it failed.
  if (post.blockingCount > 0) {
    return failJob(job.id, input.userId, "validation-failed", null, summaryText(post));
  }

  // --- 8. Store ---------------------------------------------------------
  const key = buildStorageKey(input.userId, job.id, fileName);
  let stored;
  try {
    stored = await getExportStorage().put(key, bytes, mimeTypeFor(input.type));
  } catch (error) {
    return failJob(job.id, input.userId, "storage-failed", error);
  }

  // --- 9. Complete ------------------------------------------------------
  const combinedWarnings = pre.warningCount + post.warningCount;
  await db
    .update(exportJobs)
    .set({
      status: "completed",
      fileReference: stored.key,
      fileSize: stored.size,
      checksum,
      validationStatus: combinedWarnings > 0 ? "warnings" : "passed",
      validationSummary: summaryText(post),
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(exportJobs.id, job.id), eq(exportJobs.userId, input.userId)));

  await db
    .update(manuscripts)
    .set({ lastExportedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(manuscripts.id, manuscript.id), eq(manuscripts.userId, input.userId)));

  await recordManuscriptActivity(
    input.projectId,
    input.userId,
    "manuscript_exported",
    `Exported ${input.mode === "final" ? "a final" : "a draft"} ${input.type.toUpperCase()} of "${assembled.document.metadata.title}"`,
    { type: input.type, mode: input.mode, words: assembled.document.wordCount },
  );

  return {
    kind: "completed",
    exportId: job.id,
    fileName,
    size: stored.size,
    warnings: combinedWarnings,
  };
}

// ---------------------------------------------------------------------------

async function failJob(
  exportId: string,
  userId: string,
  errorCode: string,
  error: unknown,
  summary?: string,
): Promise<ExportOutcome> {
  // Only the error name is logged — never the message, which could carry
  // manuscript text, a storage key, or a token.
  if (error) {
    console.error(
      `[export] ${errorCode}: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
  }
  const db = getDb();
  await db
    .update(exportJobs)
    .set({
      status: "failed",
      errorCode,
      errorMessageSafe: ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unknown,
      validationSummary: summary ?? null,
      validationStatus: errorCode === "validation-failed" ? "failed" : "not_run",
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(exportJobs.id, exportId), eq(exportJobs.userId, userId)));

  return {
    kind: "failed",
    exportId,
    errorCode,
    message: ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unknown,
  };
}

async function recordChecks(
  exportJobId: string,
  manuscriptId: string,
  projectId: string,
  userId: string,
  checks: ValidationCheck[],
): Promise<void> {
  if (checks.length === 0) return;
  const db = getDb();
  await db.insert(exportValidations).values(
    checks.map((check) => ({
      exportJobId,
      manuscriptId,
      projectId,
      userId,
      validationType: check.validationType as never,
      severity: check.severity as never,
      message: check.message,
      locationReference: check.locationReference,
      passed: check.passed,
      phase: check.phase,
    })),
  );
}

/**
 * Save the assembled document as a snapshot.
 *
 * Reuses an existing snapshot when the checksum matches: re-exporting an
 * unchanged manuscript in a second format should point both files at the
 * same state rather than storing the book twice.
 */
async function saveSnapshot(
  manuscriptId: string,
  projectId: string,
  userId: string,
  document: AssembledDocument,
  plainText: string,
): Promise<string> {
  const db = getDb();
  const [existing] = await db
    .select({ id: manuscriptDocuments.id })
    .from(manuscriptDocuments)
    .where(
      and(
        eq(manuscriptDocuments.manuscriptId, manuscriptId),
        eq(manuscriptDocuments.userId, userId),
        eq(manuscriptDocuments.checksum, document.metadata.checksum),
      ),
    )
    .limit(1);
  if (existing) return existing.id;

  const [{ next }] = await db
    .select({
      next: sql<number>`coalesce(max(${manuscriptDocuments.documentVersion}), 0) + 1`.mapWith(
        Number,
      ),
    })
    .from(manuscriptDocuments)
    .where(
      and(
        eq(manuscriptDocuments.manuscriptId, manuscriptId),
        eq(manuscriptDocuments.userId, userId),
      ),
    );

  const [row] = await db
    .insert(manuscriptDocuments)
    .values({
      manuscriptId,
      projectId,
      userId,
      documentVersion: next,
      contentStructure: document,
      plainTextContent: plainText,
      wordCount: document.wordCount,
      checksum: document.metadata.checksum,
    })
    .returning({ id: manuscriptDocuments.id });
  return row.id;
}

/**
 * The profile an export uses.
 *
 * Falls back to the project default, then to the built-in preset. An
 * export must never fail because nobody configured formatting — the
 * defaults are chosen to produce a reasonable book on their own.
 */
async function resolveProfile(
  userId: string,
  projectId: string,
  requestedId: string | null | undefined,
): Promise<FormatProfile> {
  const db = getDb();

  if (requestedId) {
    const [row] = await db
      .select()
      .from(formatProfiles)
      .where(and(eq(formatProfiles.id, requestedId), eq(formatProfiles.userId, userId)))
      .limit(1);
    if (row) return row;
  }

  const [projectDefault] = await db
    .select()
    .from(formatProfiles)
    .where(and(eq(formatProfiles.projectId, projectId), eq(formatProfiles.userId, userId)))
    .orderBy(desc(formatProfiles.isDefault), desc(formatProfiles.updatedAt))
    .limit(1);
  if (projectDefault) return projectDefault;

  return {
    id: null as unknown as string,
    userId,
    projectId,
    profileName: "Professional Guide",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...defaultPresetSettings(),
  } as FormatProfile;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** Export history for a project, newest first. Never includes file bytes. */
export async function listExports(
  projectId: string,
  userId: string,
  limit = 50,
): Promise<ExportJob[]> {
  const db = getDb();
  return db
    .select()
    .from(exportJobs)
    .where(and(eq(exportJobs.projectId, projectId), eq(exportJobs.userId, userId)))
    .orderBy(desc(exportJobs.createdAt))
    .limit(limit);
}

/** One export, scoped to its owner. */
export async function findOwnedExport(
  exportId: string,
  userId: string,
): Promise<ExportJob | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(exportJobs)
    .where(and(eq(exportJobs.id, exportId), eq(exportJobs.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** The validation report for one export. */
export async function listExportValidations(exportId: string, userId: string) {
  const db = getDb();
  return db
    .select()
    .from(exportValidations)
    .where(
      and(eq(exportValidations.exportJobId, exportId), eq(exportValidations.userId, userId)),
    )
    .orderBy(desc(exportValidations.severity));
}

/**
 * Whether the manuscript has moved on since an export was produced.
 *
 * Compares stored checksums, so it stays correct even after the snapshot
 * row is pruned.
 */
export async function isExportStale(
  job: ExportJob,
  projectId: string,
  userId: string,
): Promise<boolean> {
  if (!job.manuscriptChecksum) return false;
  const assembled = await assembleManuscript(projectId, userId);
  if (!assembled) return false;
  return assembled.document.metadata.checksum !== job.manuscriptChecksum;
}

export type DeleteExportOutcome = "not-found" | "deleted";

/**
 * Delete an export's file, keeping the audit row.
 *
 * The row survives with `file_deleted` set so history still shows that an
 * export happened and passed its checks. Manuscript content is never
 * touched — deleting a file is not deleting a book.
 */
export async function deleteExport(
  exportId: string,
  userId: string,
): Promise<DeleteExportOutcome> {
  const job = await findOwnedExport(exportId, userId);
  if (!job) return "not-found";

  if (job.fileReference) {
    await getExportStorage().delete(job.fileReference);
  }

  const db = getDb();
  await db
    .update(exportJobs)
    .set({
      status: "deleted",
      fileDeleted: true,
      fileReference: null,
      updatedAt: new Date(),
    })
    .where(and(eq(exportJobs.id, exportId), eq(exportJobs.userId, userId)));

  return "deleted";
}

/**
 * Read an export's bytes for download.
 *
 * The ownership check is here rather than in the route, so no caller can
 * skip it. Returns null for a missing file, a deleted one, or someone
 * else's — all indistinguishable to the requester.
 */
export async function readExportFile(
  exportId: string,
  userId: string,
): Promise<{ bytes: Buffer; fileName: string; type: ExportFileType } | null> {
  const job = await findOwnedExport(exportId, userId);
  if (!job || job.fileDeleted || !job.fileReference || job.status !== "completed") return null;

  const bytes = await getExportStorage().get(job.fileReference);
  if (!bytes) return null;

  // The stored checksum is verified on the way out. A file that changed
  // underneath us is not one to hand back as the author's manuscript.
  if (job.checksum && computeFileChecksum(bytes) !== job.checksum) {
    console.error(`[export] checksum-mismatch on download`);
    return null;
  }

  return {
    bytes,
    fileName: job.fileName ?? "manuscript",
    type: job.exportType as ExportFileType,
  };
}
