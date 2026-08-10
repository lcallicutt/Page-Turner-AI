import type { BookPlan, ChapterPlanItem } from "@/db/schema";
import { PLANNING_STEPS, type PlanningStepKey } from "./steps";

/**
 * Progress model — see docs/progress-model.md.
 *
 * Two distinct numbers exist and must not be confused:
 *
 * 1. **Planning progress (0–100)** — how much of the planning workbook is
 *    done, weighted by section (this file's `calculatePlanningProgress`).
 * 2. **Overall project progress (0–100)** — how far the whole publishing
 *    journey has come, weighted across its stages:
 *
 *        guided planning            20
 *        positioning + title        10
 *        outline                    15
 *        chapter writing            30
 *        editing and formatting     10
 *        publishing preparation      5   (Phase 6)
 *        launch preparation         10   (Phase 7)
 *
 *    100 is reachable only when the author's *selected* launch journey is
 *    complete — the launch fraction is computed over the channels and
 *    tasks that apply to their strategy, never over work they excluded.
 */
export const PLANNING_SHARE_OF_PROJECT = 0.2;

/** Overall points awarded for accepting a positioning recommendation. */
export const POSITIONING_POINTS = 5;
/** Overall points awarded for selecting a title. */
export const TITLE_POINTS = 5;
/** Overall points awarded once a draft outline exists. */
export const OUTLINE_DRAFT_POINTS = 8;
/** Overall points awarded once the outline is approved (replaces draft credit). */
export const OUTLINE_APPROVED_POINTS = 15;
/** Overall points a fully drafted and approved manuscript is worth. */
export const CHAPTER_WRITING_POINTS = 30;

/** Overall points for editing, formatting, and a validated export. */
export const EDITING_POINTS = 10;
/** Overall points for publishing preparation (Phase 6). */
export const PUBLISHING_POINTS = 5;
/** Overall points for launch preparation (Phase 7) — the final 10. */
export const LAUNCH_POINTS = 10;

/**
 * How the 10 editing points are earned.
 *
 * Weighted toward the work that actually improves the book. Reviewing and
 * resolving what the review found is 50% of the stage; matter, formatting,
 * preview, and the export itself share the rest. Generating a file is
 * worth only 10% on purpose — exporting an unreviewed manuscript is not
 * the same as finishing one.
 */
export const EDITING_WEIGHTS = {
  reviewStarted: 0.1,
  issuesReviewed: 0.15,
  revisionsResolved: 0.25,
  frontMatter: 0.15,
  backMatter: 0.1,
  formatting: 0.1,
  previewed: 0.05,
  exported: 0.1,
} as const;

/**
 * The editing stage's state, derived server-side from stored rows.
 * Never accepted from a client, like every other progress input.
 */
export interface EditingProgressState {
  reviewRun: boolean;
  /** Every finding has been looked at — none left open. */
  findingsReviewed: boolean;
  /** No blocking findings remain open. */
  blockingResolved: boolean;
  frontMatterReady: boolean;
  backMatterReady: boolean;
  formattingConfigured: boolean;
  previewed: boolean;
  exportedSuccessfully: boolean;
}

export const EMPTY_EDITING_PROGRESS: EditingProgressState = {
  reviewRun: false,
  findingsReviewed: false,
  blockingResolved: false,
  frontMatterReady: false,
  backMatterReady: false,
  formattingConfigured: false,
  previewed: false,
  exportedSuccessfully: false,
};

/** 0-1, how far the editing and formatting stage has come. */
export function calculateEditingCompletion(state: EditingProgressState): number {
  const w = EDITING_WEIGHTS;
  return Math.min(
    (state.reviewRun ? w.reviewStarted : 0) +
      (state.findingsReviewed ? w.issuesReviewed : 0) +
      (state.blockingResolved ? w.revisionsResolved : 0) +
      (state.frontMatterReady ? w.frontMatter : 0) +
      (state.backMatterReady ? w.backMatter : 0) +
      (state.formattingConfigured ? w.formatting : 0) +
      (state.previewed ? w.previewed : 0) +
      (state.exportedSuccessfully ? w.exported : 0),
    1,
  );
}

/**
 * The slice of a project's AI journey that feeds overall progress.
 * Derived server-side from saved rows — never accepted from the client.
 */
export interface AiProgressState {
  positioningAccepted: boolean;
  titleSelected: boolean;
  outlineStatus: "none" | "draft" | "approved";
  /**
   * How far chapter writing has come, 0–1. Computed from stored word
   * counts and chapter statuses by lib/manuscript/stats.ts — never a
   * figure the browser calculated.
   */
  writingCompletion?: number;
  /**
   * How far editing and formatting has come, 0–1. Derived from findings,
   * matter, formatting, and export rows.
   */
  editingCompletion?: number;
  /**
   * How far publishing preparation has come, 0–1. Derived from the
   * publishing profile, metadata, descriptions, keywords, categories,
   * pricing, ISBN decisions, checklist, and verification rows —
   * lib/publishing/readiness.ts documents the weights.
   */
  publishingCompletion?: number;
  /**
   * How far the launch journey has come, 0–1. Derived from the launch
   * profile, tasks, campaigns, metrics, and retrospective rows over the
   * *selected* journey only — lib/launch/readiness.ts documents the
   * weights and applicability rules.
   */
  launchCompletion?: number;
}

export const EMPTY_AI_PROGRESS: AiProgressState = {
  positioningAccepted: false,
  titleSelected: false,
  outlineStatus: "none",
  writingCompletion: 0,
  editingCompletion: 0,
  publishingCompletion: 0,
  launchCompletion: 0,
};

/** Overall points (0–80) contributed by positioning through launch. */
export function calculateAiPoints(ai: AiProgressState): number {
  const positioning = ai.positioningAccepted ? POSITIONING_POINTS : 0;
  const title = ai.titleSelected ? TITLE_POINTS : 0;
  const outline =
    ai.outlineStatus === "approved"
      ? OUTLINE_APPROVED_POINTS
      : ai.outlineStatus === "draft"
        ? OUTLINE_DRAFT_POINTS
        : 0;
  // Clamped rather than trusted: a completion figure outside 0–1 would
  // otherwise let a bad caller inflate the whole project's progress.
  const completion = Math.min(Math.max(ai.writingCompletion ?? 0, 0), 1);
  const editing = Math.min(Math.max(ai.editingCompletion ?? 0, 0), 1);
  const publishing = Math.min(Math.max(ai.publishingCompletion ?? 0, 0), 1);
  const launch = Math.min(Math.max(ai.launchCompletion ?? 0, 0), 1);
  return (
    positioning +
    title +
    outline +
    completion * CHAPTER_WRITING_POINTS +
    editing * EDITING_POINTS +
    publishing * PUBLISHING_POINTS +
    launch * LAUNCH_POINTS
  );
}

/** Minimum number of chapters required before a plan may be completed. */
export const MIN_CHAPTERS = 3;
export const MAX_CHAPTERS = 30;

type PlanInput = Partial<BookPlan> | null | undefined;
type ChaptersInput = Pick<ChapterPlanItem, "workingTitle" | "mainTopic">[] | null | undefined;

function filled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.some((entry) => filled(entry));
  if (typeof value === "number") return Number.isFinite(value);
  return true;
}

function ratio(values: unknown[]): number {
  if (values.length === 0) return 0;
  return values.filter(filled).length / values.length;
}

/**
 * A chapter counts toward completion once it carries real content — a title
 * or a main topic. Blank placeholder rows must not inflate progress.
 */
function isMeaningfulChapter(chapter: { workingTitle: unknown; mainTopic: unknown }): boolean {
  return filled(chapter.workingTitle) || filled(chapter.mainTopic);
}

export function countMeaningfulChapters(chapters: ChaptersInput): number {
  return (chapters ?? []).filter(isMeaningfulChapter).length;
}

/**
 * Per-section completion, 0–1. Sections are scored on the fields that carry
 * planning value, so partial work yields partial credit.
 */
export function calculateSectionCompletion(
  plan: PlanInput,
  chapters: ChaptersInput,
): Record<PlanningStepKey, number> {
  const p = plan ?? {};

  const chapterCount = countMeaningfulChapters(chapters);
  const chapterDetail = ratio(
    (chapters ?? [])
      .filter(isMeaningfulChapter)
      .flatMap((c) => [
        (c as Partial<ChapterPlanItem>).keyPoints,
        (c as Partial<ChapterPlanItem>).readerOutcome,
      ]),
  );

  return {
    "book-vision": ratio([
      p.whyWriting,
      p.readerTransformation,
      p.primaryProblem,
      p.desiredReaderAction,
      p.personalConnection,
    ]),
    "reader-avatar": ratio([
      p.readerAgeRange,
      p.readerOccupation,
      p.readerExperienceLevel,
      p.readerBiggestChallenge,
      p.readerDesiredOutcome,
      p.readerCommonObjections,
      p.readerFears,
      p.readerMotivations,
    ]),
    positioning: ratio([
      p.uniqueAngle,
      p.competingBooks,
      p.bookDifference,
      p.coreBookPromise,
      p.credibilityReason,
    ]),
    "writing-plan": ratio([
      p.targetWordCount,
      p.dailyWordGoal,
      p.weeklyWritingDays,
      p.plannedStartDate,
      p.targetCompletionDate,
      p.preferredWritingTime,
    ]),
    // Reaching the chapter minimum is most of the value; detail fields
    // (key points, reader outcome) carry the remainder.
    "chapter-plan": Math.min(chapterCount / MIN_CHAPTERS, 1) * 0.7 + chapterDetail * 0.3,
    "plan-summary": p.planningCompletedAt ? 1 : 0,
  };
}

/** Weighted planning progress, 0–100. */
export function calculatePlanningProgress(plan: PlanInput, chapters: ChaptersInput): number {
  const completion = calculateSectionCompletion(plan, chapters);
  const weighted = PLANNING_STEPS.reduce(
    (total, step) => total + completion[step.key] * step.weight,
    0,
  );
  return Math.round(Math.min(weighted, 100));
}

/**
 * Overall project progress, 0–100.
 *
 * Planning contributes at most 20, and the built stages — positioning,
 * title, outline, chapter writing, editing, and publishing preparation —
 * at most 70 more. A book that is written, edited, exported, fully
 * prepared, published, and verified reads **90**, with the last 10
 * belonging to launch preparation. Callers without AI state may omit it
 * and get planning-only progress.
 */
export function calculateProjectProgress(
  plan: PlanInput,
  chapters: ChaptersInput,
  ai: AiProgressState = EMPTY_AI_PROGRESS,
): number {
  const planningPoints = calculatePlanningProgress(plan, chapters) * PLANNING_SHARE_OF_PROJECT;
  return Math.round(Math.min(planningPoints + calculateAiPoints(ai), 100));
}

/** Whether each step has met its *required* fields (not merely partial). */
export function getStepRequirements(
  plan: PlanInput,
  chapters: ChaptersInput,
): Record<PlanningStepKey, boolean> {
  const p = plan ?? {};
  const chapterCount = countMeaningfulChapters(chapters);

  const required: Record<PlanningStepKey, boolean> = {
    "book-vision": [p.whyWriting, p.readerTransformation, p.primaryProblem].every(filled),
    "reader-avatar": [
      p.readerBiggestChallenge,
      p.readerDesiredOutcome,
      p.readerExperienceLevel,
    ].every(filled),
    positioning: [p.uniqueAngle, p.bookDifference, p.coreBookPromise].every(filled),
    "writing-plan": [p.targetWordCount, p.dailyWordGoal, p.weeklyWritingDays].every(filled),
    "chapter-plan": chapterCount >= MIN_CHAPTERS,
    "plan-summary": Boolean(p.planningCompletedAt),
  };

  return required;
}

/**
 * A plan may be marked complete only when every step except the summary
 * itself has its required fields.
 */
export function canCompletePlanning(plan: PlanInput, chapters: ChaptersInput): boolean {
  const requirements = getStepRequirements(plan, chapters);
  return (Object.keys(requirements) as PlanningStepKey[])
    .filter((key) => key !== "plan-summary")
    .every((key) => requirements[key]);
}
