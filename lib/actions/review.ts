"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { chapterBriefs, formatProfiles, manuscriptStyleSheets, manuscripts } from "@/db/schema";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findManuscript, listManuscriptChapters } from "@/lib/db/manuscript";
import { findOwnedProject } from "@/lib/db/projects";
import { assembleManuscript } from "@/lib/manuscript/assemble-manuscript";
import { runDeterministicChecks } from "@/lib/manuscript/deterministic-checks";
import {
  applyFindingSuggestion,
  replaceDeterministicFindings,
  setFindingStatus,
  startReviewRun,
  completeReviewRun,
} from "@/lib/manuscript/findings-service";
import {
  addMatterItem,
  deleteMatterItem,
  moveMatterItem,
  updateMatterItem,
} from "@/lib/manuscript/matter-service";
import { applyReplacement, previewReplacement } from "@/lib/manuscript/find-replace";
import { recordManuscriptActivity } from "@/lib/manuscript/service";
import { syncProjectProgress } from "@/lib/db/progress";
import { findPreset } from "@/lib/exports/format-presets";
import {
  addMatterSchema,
  applyFindingSchema,
  applyPresetSchema,
  applyReplacementSchema,
  deleteMatterSchema,
  formatProfileSchema,
  moveMatterSchema,
  previewReplacementSchema,
  runDeterministicChecksSchema,
  styleSheetSchema,
  updateFindingSchema,
  updateMatterSchema,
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
 * Server actions for manuscript review, matter, style, and formatting.
 *
 * Every one derives the user from the session, validates its input, and
 * performs writes whose WHERE clause carries that user id. Export
 * generation lives in lib/actions/exports.ts; AI review runs go through
 * the route handler so they share the generation gateway.
 */

const MANUSCRIPT_NOT_FOUND = "This project does not have a manuscript yet.";

async function requireManuscript(projectId: string, userId: string) {
  const project = await findOwnedProject(projectId, userId);
  if (!project) return null;
  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) return null;
  return { project, manuscript };
}

// ---------------------------------------------------------------------------
// Deterministic review
// ---------------------------------------------------------------------------

export async function runDeterministicChecksAction(
  input: unknown,
): Promise<ActionResult<{ findingCount: number; blocking: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = runDeterministicChecksSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const loaded = await requireManuscript(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);

    const assembled = await assembleManuscript(parsed.data.projectId, userId);
    if (!assembled) return failure(NOT_FOUND_ERROR);

    // Deterministic checks are free and instant, so they get their own
    // run record but never touch the AI usage allowance.
    const runId = await startReviewRun({
      manuscriptId: loaded.manuscript.id,
      projectId: parsed.data.projectId,
      userId,
      reviewType: "deterministic-full",
      provider: "deterministic",
      promptVersion: null,
      chapterScope: assembled.document.sections
        .filter((s) => s.role === "chapter" && s.sourceId)
        .map((s) => s.sourceId!),
    });

    const [styleSheet] = await getDb()
      .select()
      .from(manuscriptStyleSheets)
      .where(
        and(
          eq(manuscriptStyleSheets.manuscriptId, loaded.manuscript.id),
          eq(manuscriptStyleSheets.userId, userId),
        ),
      )
      .limit(1);

    const chapters = await listManuscriptChapters(parsed.data.projectId, userId);
    const chapterTargets = new Map(chapters.map((c) => [c.id, c.targetWordCount]));

    const briefs = await getDb()
      .select()
      .from(chapterBriefs)
      .where(
        and(
          eq(chapterBriefs.projectId, parsed.data.projectId),
          eq(chapterBriefs.userId, userId),
        ),
      );
    const requirements = new Map(
      briefs.map((brief) => [
        brief.chapterId,
        {
          needsConclusion: Boolean(brief.closingTransition?.trim()),
          needsCallToAction: Boolean(
            brief.mustInclude?.some((item) => /call to action|next step/i.test(item)),
          ),
        },
      ]),
    );

    const findings = runDeterministicChecks({
      document: assembled.document,
      assemblyIssues: assembled.issues,
      styleSheet: styleSheet ?? null,
      chapterTargets,
      chapterRequirements: requirements,
    });

    const saved = await replaceDeterministicFindings(
      loaded.manuscript.id,
      parsed.data.projectId,
      userId,
      findings,
    );

    await completeReviewRun(runId, userId, { status: "completed", findingCount: saved });
    await getDb()
      .update(manuscripts)
      .set({
        lastReviewedAt: new Date(),
        editingStatus: "reviewing",
        updatedAt: new Date(),
      })
      .where(and(eq(manuscripts.id, loaded.manuscript.id), eq(manuscripts.userId, userId)));

    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "manuscript_reviewed",
      `Ran manuscript checks and found ${saved} thing${saved === 1 ? "" : "s"} to look at`,
      { findings: saved },
    );
    await syncProjectProgress(parsed.data.projectId, userId);

    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript/review`);
    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript/findings`);

    return success({
      findingCount: saved,
      blocking: findings.filter((f) => f.severity === "blocking").length,
    });
  } catch (error) {
    logSafely("review.deterministic", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateFindingAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = updateFindingSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const outcome = await setFindingStatus(parsed.data.findingId, userId, parsed.data.status);
    if (outcome === "not-found") return failure("That finding could not be found.");
    return success(undefined);
  } catch (error) {
    logSafely("review.update-finding", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Front and back matter
// ---------------------------------------------------------------------------

/**
 * Apply a finding's suggestion to its chapter.
 *
 * The service does the careful part — verifying the quoted passage is
 * still there verbatim, snapshotting, sanitizing, and returning an
 * approved chapter to draft. This wrapper adds what every action adds:
 * the session-derived user, validation, the activity entry, a progress
 * sync, and safe errors.
 */
export async function applyFindingAction(
  input: unknown,
): Promise<ActionResult<{ chapterId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = applyFindingSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const outcome = await applyFindingSuggestion(
      parsed.data.findingId,
      userId,
      parsed.data.replacement,
    );

    switch (outcome.kind) {
      case "not-found":
        return failure(NOT_FOUND_ERROR);
      case "not-applicable":
        return failure("This note has no passage to replace. Open the chapter to act on it.");
      case "text-changed":
        return failure(
          "That passage has changed since the review, so nothing was applied. Open the chapter to make the change by hand.",
        );
      case "conflict":
        return failure("The chapter was saved elsewhere just now. Reload and try again.");
    }

    await recordManuscriptActivity(
      outcome.projectId,
      userId,
      "finding_resolved",
      outcome.edited
        ? "Applied an edited suggestion to a chapter"
        : "Applied a suggested change to a chapter",
    );
    await syncProjectProgress(outcome.projectId, userId);

    revalidatePath(`/dashboard/projects/${outcome.projectId}/manuscript/findings`);
    revalidatePath(
      `/dashboard/projects/${outcome.projectId}/manuscript/chapters/${outcome.chapterId}`,
    );

    return success({ chapterId: outcome.chapterId });
  } catch (error) {
    logSafely("review.apply-finding", error);
    return failure(GENERIC_ERROR);
  }
}

export async function addMatterAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = addMatterSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const loaded = await requireManuscript(parsed.data.projectId, userId);
    if (!loaded) return failure(MANUSCRIPT_NOT_FOUND);

    const outcome = await addMatterItem(
      loaded.manuscript.id,
      parsed.data.projectId,
      userId,
      parsed.data.matter,
      parsed.data.itemType,
    );
    if (outcome.kind === "not-found") return failure("That page type is not available.");
    if (outcome.kind === "duplicate") {
      return failure("You already have that page. Edit the existing one instead.");
    }

    revalidateMatter(parsed.data.projectId, parsed.data.matter);
    return success({ id: outcome.id });
  } catch (error) {
    logSafely("review.add-matter", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateMatterAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = updateMatterSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const outcome = await updateMatterItem(parsed.data.itemId, userId, parsed.data.matter, {
      title: parsed.data.title,
      content: parsed.data.content,
      isEnabled: parsed.data.isEnabled,
      includeInToc: parsed.data.includeInToc,
    });
    if (outcome === "not-found") return failure("That page could not be found.");
    // No revalidate on the autosave path: remounting the editor mid-save
    // discards whatever the author typed while it was in flight.
    return success(undefined);
  } catch (error) {
    logSafely("review.update-matter", error);
    return failure(GENERIC_ERROR);
  }
}

export async function moveMatterAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = moveMatterSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const outcome = await moveMatterItem(
      parsed.data.itemId,
      userId,
      parsed.data.matter,
      parsed.data.direction,
    );
    if (outcome === "not-found") return failure("That page could not be found.");
    return success(undefined);
  } catch (error) {
    logSafely("review.move-matter", error);
    return failure(GENERIC_ERROR);
  }
}

export async function deleteMatterAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = deleteMatterSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const outcome = await deleteMatterItem(parsed.data.itemId, userId, parsed.data.matter);
    if (outcome === "not-found") return failure("That page could not be found.");
    return success(undefined);
  } catch (error) {
    logSafely("review.delete-matter", error);
    return failure(GENERIC_ERROR);
  }
}

function revalidateMatter(projectId: string, matter: "front" | "back"): void {
  const path = matter === "front" ? "front-matter" : "back-matter";
  revalidatePath(`/dashboard/projects/${projectId}/manuscript/${path}`);
}

// ---------------------------------------------------------------------------
// Style sheet
// ---------------------------------------------------------------------------

export async function saveStyleSheetAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = styleSheetSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const loaded = await requireManuscript(parsed.data.projectId, userId);
    if (!loaded) return failure(MANUSCRIPT_NOT_FOUND);

    const { projectId, ...rest } = parsed.data;
    const values = {
      manuscriptId: loaded.manuscript.id,
      projectId,
      userId,
      preferredTerms: rest.preferredTerms ?? null,
      prohibitedTerms: rest.prohibitedTerms ?? null,
      capitalizationRules: rest.capitalizationRules ?? null,
      hyphenationRules: rest.hyphenationRules ?? null,
      acronymRules: rest.acronymRules ?? null,
      numberStyle: rest.numberStyle,
      pointOfView: rest.pointOfView,
      contractionPreference: rest.contractionPreference,
      headingStyle: rest.headingStyle,
      customRules: rest.customRules?.trim() || null,
    };

    await getDb()
      .insert(manuscriptStyleSheets)
      .values(values)
      .onConflictDoUpdate({
        target: manuscriptStyleSheets.manuscriptId,
        set: { ...values, updatedAt: new Date() },
        // Without this, someone knowing another author's manuscript id
        // could overwrite their house style.
        setWhere: eq(manuscriptStyleSheets.userId, userId),
      });

    revalidatePath(`/dashboard/projects/${projectId}/manuscript/edit`);
    return success(undefined);
  } catch (error) {
    logSafely("review.style-sheet", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Find and replace
// ---------------------------------------------------------------------------

export async function previewReplacementAction(input: unknown) {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = previewReplacementSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const project = await findOwnedProject(parsed.data.projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const preview = await previewReplacement(
      parsed.data.projectId,
      userId,
      {
        search: parsed.data.search,
        replacement: parsed.data.replacement,
        caseSensitive: parsed.data.caseSensitive,
        wholeWord: parsed.data.wholeWord,
      },
      {
        includeFrontMatter: parsed.data.includeFrontMatter ?? false,
        includeBackMatter: parsed.data.includeBackMatter ?? false,
      },
    );
    return success(preview);
  } catch (error) {
    logSafely("review.preview-replacement", error);
    return failure(GENERIC_ERROR);
  }
}

export async function applyReplacementAction(
  input: unknown,
): Promise<
  ActionResult<{ chaptersChanged: number; occurrencesReplaced: number; matterChanged: number }>
> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = applyReplacementSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const project = await findOwnedProject(parsed.data.projectId, userId);
    if (!project) return failure(NOT_FOUND_ERROR);

    const outcome = await applyReplacement(
      parsed.data.projectId,
      userId,
      {
        search: parsed.data.search,
        replacement: parsed.data.replacement,
        caseSensitive: parsed.data.caseSensitive,
        wholeWord: parsed.data.wholeWord,
      },
      parsed.data.chapterIds,
      {
        front: parsed.data.frontMatterItemIds,
        back: parsed.data.backMatterItemIds,
      },
    );

    if (outcome.kind === "no-chapters") {
      return failure("Choose at least one chapter or page.");
    }

    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "global_replacement_applied",
      `Replaced "${parsed.data.search}" with "${parsed.data.replacement}" in ${outcome.chaptersChanged} chapter${outcome.chaptersChanged === 1 ? "" : "s"}`,
      { chapters: outcome.chaptersChanged, occurrences: outcome.occurrencesReplaced },
    );
    await syncProjectProgress(parsed.data.projectId, userId);

    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript`);
    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript/edit`);

    return success({
      chaptersChanged: outcome.chaptersChanged,
      occurrencesReplaced: outcome.occurrencesReplaced,
      matterChanged: outcome.matterChanged,
    });
  } catch (error) {
    logSafely("review.apply-replacement", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export async function applyPresetAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = applyPresetSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const preset = findPreset(parsed.data.presetKey);
  if (!preset) return failure("That preset is not available.");

  try {
    const loaded = await requireManuscript(parsed.data.projectId, userId);
    if (!loaded) return failure(MANUSCRIPT_NOT_FOUND);

    const db = getDb();
    const [existing] = await db
      .select({ id: formatProfiles.id })
      .from(formatProfiles)
      .where(
        and(
          eq(formatProfiles.projectId, parsed.data.projectId),
          eq(formatProfiles.userId, userId),
        ),
      )
      .limit(1);

    if (existing) {
      await db
        .update(formatProfiles)
        .set({ ...preset.settings, profileName: preset.name, updatedAt: new Date() })
        .where(and(eq(formatProfiles.id, existing.id), eq(formatProfiles.userId, userId)));
    } else {
      await db.insert(formatProfiles).values({
        userId,
        projectId: parsed.data.projectId,
        profileName: preset.name,
        ...preset.settings,
      });
    }

    await markFormatted(loaded.manuscript.id, userId);
    revalidatePath(`/dashboard/projects/${parsed.data.projectId}/manuscript/formatting`);
    return success(undefined);
  } catch (error) {
    logSafely("review.apply-preset", error);
    return failure(GENERIC_ERROR);
  }
}

export async function saveFormatProfileAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure("You need to be signed in to do that.");

  const parsed = formatProfileSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const loaded = await requireManuscript(parsed.data.projectId, userId);
    if (!loaded) return failure(MANUSCRIPT_NOT_FOUND);

    const { projectId, ...settings } = parsed.data;
    const db = getDb();
    const [existing] = await db
      .select({ id: formatProfiles.id })
      .from(formatProfiles)
      .where(and(eq(formatProfiles.projectId, projectId), eq(formatProfiles.userId, userId)))
      .limit(1);

    if (existing) {
      await db
        .update(formatProfiles)
        .set({ ...settings, updatedAt: new Date() })
        .where(and(eq(formatProfiles.id, existing.id), eq(formatProfiles.userId, userId)));
    } else {
      await db.insert(formatProfiles).values({ userId, projectId, ...settings });
    }

    await markFormatted(loaded.manuscript.id, userId);
    revalidatePath(`/dashboard/projects/${projectId}/manuscript/formatting`);
    revalidatePath(`/dashboard/projects/${projectId}/manuscript/preview`);
    return success(undefined);
  } catch (error) {
    logSafely("review.save-format-profile", error);
    return failure(GENERIC_ERROR);
  }
}

async function markFormatted(manuscriptId: string, userId: string): Promise<void> {
  await getDb()
    .update(manuscripts)
    .set({
      formattingStatus: "preview_ready",
      lastFormattedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(manuscripts.id, manuscriptId), eq(manuscripts.userId, userId)));
}
