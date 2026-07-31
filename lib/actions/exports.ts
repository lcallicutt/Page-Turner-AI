"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUserId } from "@/lib/auth/current-user";
import {
  deleteExport,
  findOwnedExport,
  runExport,
  type ExportOutcome,
} from "@/lib/exports/export-service";
import { recordManuscriptActivity } from "@/lib/manuscript/service";
import { syncProjectProgress } from "@/lib/db/progress";
import {
  exportIdSchema,
  regenerateExportSchema,
  startExportSchema,
} from "@/lib/validations/review";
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
 * Export actions.
 *
 * Thin wrappers: the pipeline, its ownership checks, and its validation
 * all live in lib/exports/export-service.ts, so no caller — here or in a
 * future route — can skip them.
 */

export interface ExportActionResult {
  exportId: string;
  fileName?: string;
  warnings?: number;
  /** Set when validation refused the export. */
  blockedBy?: { message: string; severity: string }[];
}

export async function startExportAction(
  input: unknown,
): Promise<ActionResult<ExportActionResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = startExportSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const outcome = await runExport({
      projectId: parsed.data.projectId,
      userId,
      type: parsed.data.type,
      mode: parsed.data.mode,
      formatProfileId: parsed.data.formatProfileId ?? null,
    });

    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/exports`);
    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript`);

    if (outcome.kind === "completed") {
      await syncProjectProgress(parsed.data.projectId, userId);
    }

    return toResult(outcome);
  } catch (error) {
    logSafely("exports.start", error);
    return failure(GENERIC_ERROR);
  }
}

/**
 * Re-run an export with the settings it used, against the current
 * manuscript.
 *
 * A new row and a new file. The original stays downloadable, because an
 * author who sent a file to a proofreader must still be able to fetch
 * what they read.
 */
export async function regenerateExportAction(
  input: unknown,
): Promise<ActionResult<ExportActionResult>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = regenerateExportSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const original = await findOwnedExport(parsed.data.exportId, userId);
    if (!original) return failure(NOT_FOUND_ERROR);

    const outcome = await runExport({
      projectId: original.projectId,
      userId,
      type: original.exportType as "docx" | "pdf",
      mode: original.exportMode,
      formatProfileId: original.formatProfileId,
    });

    revalidatePath(`/dashboard/projects/${original.projectId}/exports`);
    if (outcome.kind === "completed") {
      await syncProjectProgress(original.projectId, userId);
    }
    return toResult(outcome);
  } catch (error) {
    logSafely("exports.regenerate", error);
    return failure(GENERIC_ERROR);
  }
}

export async function deleteExportAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = exportIdSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const job = await findOwnedExport(parsed.data.exportId, userId);
    if (!job) return failure(NOT_FOUND_ERROR);

    const outcome = await deleteExport(parsed.data.exportId, userId);
    if (outcome === "not-found") return failure(NOT_FOUND_ERROR);

    await recordManuscriptActivity(
      job.projectId,
      userId,
      "export_deleted",
      `Deleted an export file (${job.exportType.toUpperCase()})`,
    );
    revalidatePath(`/dashboard/projects/${job.projectId}/exports`);
    return success(undefined);
  } catch (error) {
    logSafely("exports.delete", error);
    return failure(GENERIC_ERROR);
  }
}

function toResult(outcome: ExportOutcome): ActionResult<ExportActionResult> {
  switch (outcome.kind) {
    case "not-found":
      return failure(NOT_FOUND_ERROR);
    case "no-manuscript":
      return failure("Start your manuscript before exporting it.");
    case "blocked":
      return success({
        exportId: outcome.exportId,
        // The specific failed checks, so the author knows what to fix
        // rather than being told "not ready" with no explanation.
        blockedBy: outcome.checks.map((check) => ({
          message: check.message,
          severity: check.severity,
        })),
      });
    case "failed":
      return failure(outcome.message);
    case "completed":
      return success({
        exportId: outcome.exportId,
        fileName: outcome.fileName,
        warnings: outcome.warnings,
      });
  }
}
