import "server-only";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, type DbExecutor } from "@/lib/db";
import {
  outlineChapters,
  outlines,
  positioningRecommendations,
  projectActivities,
  projects,
  titleOptions,
  type NewOutlineChapter,
  type OutlineChapter,
  type Project,
} from "@/db/schema";
import { findCurrentOutline, findOutlineVersion } from "@/lib/db/ai";
import { findOwnedProjectWithPlan, type ProjectWithPlan } from "@/lib/db/projects";
import { syncProjectProgress } from "@/lib/db/progress";
import { AiError } from "./errors";
import { runStructuredGeneration } from "./generation-service";
import {
  buildOutlineChapterPrompt,
  buildOutlinePrompt,
  OUTLINE_CHAPTER_PROMPT_VERSION,
  OUTLINE_PROMPT_VERSION,
} from "./prompts/outline";
import { buildPositioningPrompt, POSITIONING_PROMPT_VERSION } from "./prompts/positioning";
import { buildTitlesPrompt, TITLES_PROMPT_VERSION } from "./prompts/titles";
import {
  outlineChapterRegenOutputSchema,
  outlineOutputSchema,
  type OutlineChapterOutput,
  type OutlineOutput,
} from "./schemas/outline";
import { positioningOutputSchema } from "./schemas/positioning";
import { titlesOutputSchema } from "./schemas/titles";

/**
 * Feature-level AI flows. Each one:
 *   1. loads the project scoped to its owner (the IDOR guard)
 *   2. builds a versioned prompt from owned data
 *   3. runs the generation through the shared gateway (usage limits,
 *      duplicate lock, audit trail)
 *   4. persists results and advances derived project state
 *
 * Nothing here trusts client input beyond ids that are re-checked against
 * ownership, and free-text instructions that are sanitized into data blocks.
 */

const AI_STAGE_ORDER = [
  "not-started",
  "positioning",
  "titles",
  "outline",
  "outline-approved",
  "chapter-writing",
  "manuscript-complete",
] as const;
type AiStage = (typeof AI_STAGE_ORDER)[number];

/** Advance ai_stage forward only — revisiting an earlier tool never rewinds. */
async function advanceAiStage(project: Project, stage: AiStage): Promise<void> {
  if (AI_STAGE_ORDER.indexOf(stage) <= AI_STAGE_ORDER.indexOf(project.aiStage)) return;
  const db = getDb();
  await db
    .update(projects)
    .set({ aiStage: stage, updatedAt: new Date() })
    .where(and(eq(projects.id, project.id), eq(projects.userId, project.userId)));
}

async function recordAiActivity(
  projectId: string,
  userId: string,
  activityType:
    | "positioning_generated"
    | "positioning_accepted"
    | "titles_generated"
    | "title_selected"
    | "outline_generated"
    | "outline_edited"
    | "outline_restored"
    | "outline_approved",
  description: string,
  metadata?: Record<string, string | number>,
): Promise<void> {
  const db = getDb();
  await db
    .insert(projectActivities)
    .values({ projectId, userId, activityType, description, metadata });
}

async function loadOwnedOrThrow(projectId: string, userId: string): Promise<ProjectWithPlan> {
  const loaded = await findOwnedProjectWithPlan(projectId, userId);
  if (!loaded) {
    // Same not-found shape whether the project is missing or someone
    // else's; callers translate this to their standard not-found reply.
    throw new AiError("provider", "Project not found");
  }
  return loaded;
}

// ---------------------------------------------------------------------------
// Positioning
// ---------------------------------------------------------------------------

export async function generatePositioningForProject(projectId: string, userId: string) {
  const loaded = await loadOwnedOrThrow(projectId, userId);
  const prompt = buildPositioningPrompt(loaded);

  const result = await runStructuredGeneration({
    userId,
    projectId,
    kind: "positioning",
    promptVersion: POSITIONING_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: positioningOutputSchema,
    persist: async (output, generationId) => {
      const db = getDb();
      const [row] = await db
        .insert(positioningRecommendations)
        .values({ projectId, userId, generationId, content: output })
        .returning();
      return row;
    },
  });

  const recommendation = result.persisted;

  await advanceAiStage(loaded.project, "positioning");
  await recordAiActivity(
    projectId,
    userId,
    "positioning_generated",
    `Generated a positioning recommendation for "${loaded.project.title}"`,
  );

  return { recommendation, generationId: result.generationId };
}

export async function acceptPositioning(
  projectId: string,
  userId: string,
  recommendationId: string,
): Promise<boolean> {
  const db = getDb();

  // Accepting is one statement, not a clear-then-stamp pair: the chosen row
  // gets a timestamp and every other row is cleared in the same UPDATE.
  //
  // The WHERE deliberately spans *every* recommendation for the project
  // rather than just the chosen and currently-accepted rows. Concurrent
  // accepts each read their own snapshot, in which no row is accepted yet,
  // so a narrower filter would have each statement touch only its own row
  // and happily leave three "accepted" recommendations behind. Matching all
  // rows makes Postgres' row locks serialize the statements: the last
  // writer wins outright and exactly one row ends up accepted.
  //
  // Scoped to the owner, so `returning` also proves the id really belongs
  // to this project and user.
  const updated = await db
    .update(positioningRecommendations)
    .set({
      acceptedAt: sql`case when ${positioningRecommendations.id} = ${recommendationId} then now() else null end`,
    })
    .where(
      and(
        eq(positioningRecommendations.projectId, projectId),
        eq(positioningRecommendations.userId, userId),
      ),
    )
    .returning({
      id: positioningRecommendations.id,
      acceptedAt: positioningRecommendations.acceptedAt,
    });

  const accepted = updated.some(
    (row) => row.id === recommendationId && row.acceptedAt !== null,
  );
  if (!accepted) return false;

  await syncProjectProgress(projectId, userId);
  await recordAiActivity(
    projectId,
    userId,
    "positioning_accepted",
    "Accepted a positioning recommendation",
  );
  return true;
}

// ---------------------------------------------------------------------------
// Titles
// ---------------------------------------------------------------------------

export async function generateTitlesForProject(projectId: string, userId: string) {
  const loaded = await loadOwnedOrThrow(projectId, userId);

  const acceptedRows = await getDb()
    .select({ content: positioningRecommendations.content })
    .from(positioningRecommendations)
    .where(
      and(
        eq(positioningRecommendations.projectId, projectId),
        eq(positioningRecommendations.userId, userId),
        isNotNull(positioningRecommendations.acceptedAt),
      ),
    )
    .limit(1);

  const prompt = buildTitlesPrompt({
    project: loaded.project,
    plan: loaded.plan,
    positioning: acceptedRows[0]?.content ?? null,
  });

  const result = await runStructuredGeneration({
    userId,
    projectId,
    kind: "titles",
    promptVersion: TITLES_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: titlesOutputSchema,
    persist: async (output, generationId) => {
      if (output.options.length === 0) {
        throw new AiError("invalid-output", "Title generation returned no options", {
          retryable: true,
        });
      }
      const db = getDb();
      return db
        .insert(titleOptions)
        .values(
          output.options.map((option, index) => ({
            projectId,
            userId,
            generationId,
            title: option.title,
            subtitle: option.subtitle || null,
            style: option.style,
            rationale: option.rationale || null,
            sortOrder: index,
          })),
        )
        .returning();
    },
  });

  const options = result.persisted;

  await advanceAiStage(loaded.project, "titles");
  await recordAiActivity(
    projectId,
    userId,
    "titles_generated",
    `Generated ${options.length} title options for "${loaded.project.title}"`,
    { count: options.length },
  );

  return { options, generationId: result.generationId };
}

export async function selectTitle(
  projectId: string,
  userId: string,
  selection:
    | { kind: "option"; titleOptionId: string }
    | { kind: "custom"; title: string; subtitle: string | null },
): Promise<{ title: string; subtitle: string | null } | null> {
  const db = getDb();

  let title: string;
  let subtitle: string | null;

  if (selection.kind === "option") {
    const stamped = await db
      .update(titleOptions)
      .set({ selectedAt: new Date() })
      .where(
        and(
          eq(titleOptions.id, selection.titleOptionId),
          eq(titleOptions.projectId, projectId),
          eq(titleOptions.userId, userId),
        ),
      )
      .returning({ title: titleOptions.title, subtitle: titleOptions.subtitle });
    if (stamped.length === 0) return null;

    ({ title, subtitle } = stamped[0]);

    // A single selection at a time: clear the mark from every other option.
    await db
      .update(titleOptions)
      .set({ selectedAt: null })
      .where(
        and(
          eq(titleOptions.projectId, projectId),
          eq(titleOptions.userId, userId),
          isNotNull(titleOptions.selectedAt),
          sql`${titleOptions.id} <> ${selection.titleOptionId}`,
        ),
      );
  } else {
    title = selection.title;
    subtitle = selection.subtitle;
    // A custom title unselects any generated option.
    await db
      .update(titleOptions)
      .set({ selectedAt: null })
      .where(
        and(
          eq(titleOptions.projectId, projectId),
          eq(titleOptions.userId, userId),
          isNotNull(titleOptions.selectedAt),
        ),
      );
  }

  const updated = await db
    .update(projects)
    .set({ selectedTitle: title, selectedSubtitle: subtitle, updatedAt: new Date() })
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .returning({ id: projects.id });
  if (updated.length === 0) return null;

  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);
  if (project) await advanceAiStage(project, "titles");

  await syncProjectProgress(projectId, userId);
  await recordAiActivity(projectId, userId, "title_selected", "Selected a book title");

  return { title, subtitle };
}

// ---------------------------------------------------------------------------
// Outline
// ---------------------------------------------------------------------------

/** Chapters as they are written into a new outline version. */
export interface OutlineChapterDraft {
  title: string;
  summary: string | null;
  keyPoints: string[] | null;
  readerOutcome: string | null;
  estimatedWordCount: number | null;
  sections: { title: string; summary: string }[] | null;
}

export interface OutlineDraft {
  source: "generated" | "edited" | "restored";
  generationId?: string | null;
  restoredFromVersion?: number | null;
  introductionSummary: string | null;
  introductionHook: string | null;
  conclusionSummary: string | null;
  conclusionCallToAction: string | null;
  chapters: OutlineChapterDraft[];
}

/**
 * Write a new outline version and make it current, in one transaction.
 * Versions are append-only: nothing here deletes or mutates older versions,
 * which is what makes restore trustworthy.
 */
export async function createOutlineVersion(
  projectId: string,
  userId: string,
  draft: OutlineDraft,
  executor?: DbExecutor,
): Promise<{ outlineId: string; version: number }> {
  // When the caller already holds a transaction, join it rather than
  // opening a second one that could interleave with the caller's writes.
  const run = async (tx: DbExecutor): Promise<{ outlineId: string; version: number }> => {
    // Serialize against outline saves, which lock the same row. Without
    // this a generation finishing mid-save could be demoted by a version
    // the save mints from older editor state. Re-locking inside a
    // transaction that already holds the row is a no-op.
    await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .limit(1)
      .for("update");

    const [{ nextVersion }] = await tx
      .select({
        nextVersion: sql<number>`coalesce(max(${outlines.version}), 0) + 1`.mapWith(Number),
      })
      .from(outlines)
      .where(and(eq(outlines.projectId, projectId), eq(outlines.userId, userId)));

    await tx
      .update(outlines)
      .set({ isCurrent: false, updatedAt: new Date() })
      .where(
        and(
          eq(outlines.projectId, projectId),
          eq(outlines.userId, userId),
          eq(outlines.isCurrent, true),
        ),
      );

    const [created] = await tx
      .insert(outlines)
      .values({
        projectId,
        userId,
        version: nextVersion,
        source: draft.source,
        generationId: draft.generationId ?? null,
        restoredFromVersion: draft.restoredFromVersion ?? null,
        isCurrent: true,
        introductionSummary: draft.introductionSummary,
        introductionHook: draft.introductionHook,
        conclusionSummary: draft.conclusionSummary,
        conclusionCallToAction: draft.conclusionCallToAction,
      })
      .returning({ id: outlines.id });

    if (draft.chapters.length > 0) {
      const rows: NewOutlineChapter[] = draft.chapters.map((chapter, index) => ({
        outlineId: created.id,
        projectId,
        userId,
        chapterNumber: index + 1,
        sortOrder: index,
        title: chapter.title,
        summary: chapter.summary,
        keyPoints: chapter.keyPoints,
        readerOutcome: chapter.readerOutcome,
        estimatedWordCount: chapter.estimatedWordCount,
        sections: chapter.sections,
      }));
      await tx.insert(outlineChapters).values(rows);
    }

    return { outlineId: created.id, version: nextVersion };
  };

  if (executor) return run(executor);
  return getDb().transaction(run);
}

/**
 * Replace the content of an existing outline version in place. Only ever
 * called for the *working copy* (source = "edited", current): generated and
 * restored versions stay immutable so history can be trusted, while
 * autosaved manual edits collapse into one editable version instead of
 * minting a version per keystroke burst.
 */
export async function replaceOutlineContent(
  outlineId: string,
  projectId: string,
  userId: string,
  draft: Omit<OutlineDraft, "source" | "generationId" | "restoredFromVersion">,
  executor?: DbExecutor,
): Promise<void> {
  const run = async (tx: DbExecutor): Promise<void> => {
    const updated = await tx
      .update(outlines)
      .set({
        introductionSummary: draft.introductionSummary,
        introductionHook: draft.introductionHook,
        conclusionSummary: draft.conclusionSummary,
        conclusionCallToAction: draft.conclusionCallToAction,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(outlines.id, outlineId),
          eq(outlines.projectId, projectId),
          eq(outlines.userId, userId),
          // An in-place rewrite may only ever touch a current, hand-edited
          // working copy — never a generated or restored snapshot that
          // history points at.
          eq(outlines.isCurrent, true),
          eq(outlines.source, "edited"),
        ),
      )
      .returning({ id: outlines.id });

    // The guard above matched nothing, so this version is not an editable
    // working copy. Stop here: deleting the chapters anyway would empty
    // the very outline the guard exists to protect.
    if (updated.length === 0) {
      throw new Error("Outline is no longer an editable working copy");
    }

    await tx
      .delete(outlineChapters)
      .where(and(eq(outlineChapters.outlineId, outlineId), eq(outlineChapters.userId, userId)));

    if (draft.chapters.length > 0) {
      await tx.insert(outlineChapters).values(
        draft.chapters.map((chapter, index) => ({
          outlineId,
          projectId,
          userId,
          chapterNumber: index + 1,
          sortOrder: index,
          title: chapter.title,
          summary: chapter.summary,
          keyPoints: chapter.keyPoints,
          readerOutcome: chapter.readerOutcome,
          estimatedWordCount: chapter.estimatedWordCount,
          sections: chapter.sections,
        })),
      );
    }
  };

  if (executor) return run(executor);
  await getDb().transaction(run);
}

export type SaveOutlineOutcome =
  | { kind: "not-found" }
  | { kind: "no-outline" }
  | { kind: "stale"; version: number; outlineId: string }
  | { kind: "saved"; version: number; outlineId: string };

/**
 * Persist a round of manual outline edits.
 *
 * `expectedOutlineId` is the version the editor believes it is writing to.
 * The first edit after a generated or restored version snapshots a new
 * working copy, so the id changes — the outcome carries the id that is
 * current afterwards and the editor must send *that* one next time.
 * A mismatch means someone else moved the outline on (a generation, a
 * restore, another tab) and the edit is dropped rather than applied over
 * newer content.
 *
 * Runs in one transaction that locks the project row, so a concurrent
 * approval or generation cannot interleave with the read-decide-write.
 */
export async function saveOutlineDraft(
  projectId: string,
  userId: string,
  expectedOutlineId: string,
  content: Omit<OutlineDraft, "source" | "generationId" | "restoredFromVersion">,
): Promise<SaveOutlineOutcome> {
  const db = getDb();
  return db.transaction(async (tx): Promise<SaveOutlineOutcome> => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .limit(1)
      .for("update");
    if (!project) return { kind: "not-found" };

    const current = await findCurrentOutline(projectId, userId, tx);
    if (!current) return { kind: "no-outline" };

    if (current.outline.id !== expectedOutlineId) {
      return {
        kind: "stale",
        version: current.outline.version,
        outlineId: current.outline.id,
      };
    }

    let version: number;
    let outlineId: string;
    const isWorkingCopy =
      current.outline.source === "edited" && project.outlineStatus !== "approved";
    if (isWorkingCopy) {
      await replaceOutlineContent(current.outline.id, projectId, userId, content, tx);
      version = current.outline.version;
      outlineId = current.outline.id;
    } else {
      ({ version, outlineId } = await createOutlineVersion(
        projectId,
        userId,
        { source: "edited", ...content },
        tx,
      ));
    }

    await tx
      .update(projects)
      .set({ outlineStatus: "draft", outlineApprovedAt: null, updatedAt: new Date() })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    return { kind: "saved", version, outlineId };
  });
}

export type RestoreOutlineOutcome =
  | { kind: "not-found" }
  | { kind: "missing" }
  | { kind: "already-current"; version: number }
  | { kind: "restored"; version: number };

/**
 * Copy an earlier outline version forward as the new current one.
 *
 * The copy and the project's return to draft are one transaction: a project
 * left "approved" while its current outline is a freshly restored draft
 * would misrepresent what was actually approved. The project row is locked
 * first, so a concurrent save or approval serializes behind this.
 */
export async function restoreOutlineVersion(
  projectId: string,
  userId: string,
  version: number,
): Promise<RestoreOutlineOutcome> {
  const db = getDb();
  return db.transaction(async (tx): Promise<RestoreOutlineOutcome> => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .limit(1)
      .for("update");
    if (!project) return { kind: "not-found" };

    const target = await findOutlineVersion(projectId, userId, version, tx);
    if (!target) return { kind: "missing" };
    if (target.outline.isCurrent) {
      return { kind: "already-current", version: target.outline.version };
    }

    const { version: newVersion } = await createOutlineVersion(
      projectId,
      userId,
      {
        source: "restored",
        restoredFromVersion: target.outline.version,
        introductionSummary: target.outline.introductionSummary,
        introductionHook: target.outline.introductionHook,
        conclusionSummary: target.outline.conclusionSummary,
        conclusionCallToAction: target.outline.conclusionCallToAction,
        chapters: target.chapters.map(storedChapterToDraft),
      },
      tx,
    );

    await tx
      .update(projects)
      .set({ outlineStatus: "draft", outlineApprovedAt: null, updatedAt: new Date() })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));

    return { kind: "restored", version: newVersion };
  });
}

function outputChapterToDraft(chapter: OutlineChapterOutput): OutlineChapterDraft {
  return {
    title: chapter.title,
    summary: chapter.summary || null,
    keyPoints: chapter.keyPoints.length > 0 ? chapter.keyPoints : null,
    readerOutcome: chapter.readerOutcome || null,
    estimatedWordCount: Number.isFinite(chapter.estimatedWordCount)
      ? Math.max(0, Math.round(chapter.estimatedWordCount))
      : null,
    sections: chapter.sections && chapter.sections.length > 0 ? chapter.sections : null,
  };
}

function outputToDraft(output: OutlineOutput, generationId: string): OutlineDraft {
  return {
    source: "generated",
    generationId,
    introductionSummary: output.introduction.summary || null,
    introductionHook: output.introduction.hook || null,
    conclusionSummary: output.conclusion.summary || null,
    conclusionCallToAction: output.conclusion.callToAction || null,
    chapters: output.chapters.map(outputChapterToDraft),
  };
}

/** Mark the outline drafted on the project; never rewinds an approval. */
async function markOutlineDrafted(projectId: string, userId: string): Promise<void> {
  const db = getDb();
  await db
    .update(projects)
    .set({
      outlineStatus: "draft",
      outlineApprovedAt: null,
      // A project with an outline is in the outline stage of its journey
      // (until Phase 4 starts writing).
      status: "outline",
      updatedAt: new Date(),
    })
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
}

export async function generateOutlineForProject(projectId: string, userId: string) {
  const loaded = await loadOwnedOrThrow(projectId, userId);
  const prompt = buildOutlinePrompt(loaded);

  const result = await runStructuredGeneration({
    userId,
    projectId,
    kind: "outline",
    promptVersion: OUTLINE_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: outlineOutputSchema,
    persist: async (output, generationId) => {
      if (output.chapters.length === 0) {
        throw new AiError("invalid-output", "Outline came back without chapters", {
          retryable: true,
        });
      }
      return createOutlineVersion(projectId, userId, outputToDraft(output, generationId));
    },
  });

  const { version } = result.persisted;

  await markOutlineDrafted(projectId, userId);
  await advanceAiStage(loaded.project, "outline");
  await syncProjectProgress(projectId, userId);
  await recordAiActivity(
    projectId,
    userId,
    "outline_generated",
    `Generated outline v${version} for "${loaded.project.title}"`,
    { version },
  );

  return { version, generationId: result.generationId };
}

function storedChapterToDraft(chapter: OutlineChapter): OutlineChapterDraft {
  return {
    title: chapter.title,
    summary: chapter.summary,
    keyPoints: chapter.keyPoints,
    readerOutcome: chapter.readerOutcome,
    estimatedWordCount: chapter.estimatedWordCount,
    sections: chapter.sections,
  };
}

/**
 * Regenerate a single chapter. The result lands in a *new* version whose
 * other chapters are copied verbatim from the current one — the author's
 * approved or edited work on the rest of the outline is never touched.
 */
export async function regenerateOutlineChapter(
  projectId: string,
  userId: string,
  chapterIndex: number,
  instructions: string | null,
) {
  const loaded = await loadOwnedOrThrow(projectId, userId);
  const current = await findCurrentOutline(projectId, userId);
  if (!current || current.chapters.length === 0) {
    throw new AiError("provider", "No outline to regenerate against");
  }
  if (chapterIndex < 0 || chapterIndex >= current.chapters.length) {
    throw new AiError("provider", "Chapter index out of range");
  }

  const prompt = buildOutlineChapterPrompt({
    project: loaded.project,
    plan: loaded.plan,
    chapters: loaded.chapters,
    outlineChapters: current.chapters.map((chapter) => ({
      title: chapter.title,
      summary: chapter.summary ?? "",
    })),
    chapterIndex,
    instructions,
  });

  const result = await runStructuredGeneration({
    userId,
    projectId,
    kind: "outline-chapter",
    promptVersion: OUTLINE_CHAPTER_PROMPT_VERSION,
    system: prompt.system,
    user: prompt.user,
    schema: outlineChapterRegenOutputSchema,
    persist: async (output, generationId) => {
      // Re-read instead of reusing the snapshot taken before the model
      // call. Generation takes seconds, and an autosave or another
      // regeneration can land in that window — rebuilding from the stale
      // copy would silently revert whatever it wrote. Note that comparing
      // outline ids would not be enough: an autosave into an existing
      // working copy rewrites its content in place, keeping the same id.
      const fresh = await findCurrentOutline(projectId, userId);
      if (!fresh || fresh.chapters.length === 0) {
        throw new AiError("provider", "The outline changed while regenerating");
      }
      if (chapterIndex >= fresh.chapters.length) {
        throw new AiError("provider", "That chapter no longer exists in the outline");
      }
      // The chapter is addressed by position, and positions are not stable:
      // reordering or deleting during the model call would silently point
      // this result at a different chapter than the prompt described. Chapter
      // rows are recreated per version, so there is no id to follow — compare
      // the title we generated against instead and refuse on a mismatch
      // rather than overwriting the wrong chapter.
      if (fresh.chapters[chapterIndex].title !== current.chapters[chapterIndex].title) {
        throw new AiError(
          "provider",
          "That chapter moved while regenerating — try again from the current outline",
        );
      }

      // Everything except the regenerated chapter comes from the fresh
      // read, so concurrent edits survive.
      const chapters = fresh.chapters.map((chapter, index) =>
        index === chapterIndex
          ? outputChapterToDraft(output.chapter)
          : storedChapterToDraft(chapter),
      );

      return createOutlineVersion(projectId, userId, {
        source: "generated",
        generationId,
        introductionSummary: fresh.outline.introductionSummary,
        introductionHook: fresh.outline.introductionHook,
        conclusionSummary: fresh.outline.conclusionSummary,
        conclusionCallToAction: fresh.outline.conclusionCallToAction,
        chapters,
      });
    },
  });

  const { version } = result.persisted;

  await markOutlineDrafted(projectId, userId);
  await syncProjectProgress(projectId, userId);
  await recordAiActivity(
    projectId,
    userId,
    "outline_generated",
    `Regenerated chapter ${chapterIndex + 1} into outline v${version}`,
    { version, chapter: chapterIndex + 1 },
  );

  return { version, generationId: result.generationId };
}
