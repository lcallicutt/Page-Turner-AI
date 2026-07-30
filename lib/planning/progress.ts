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
 *        editing and formatting     10   (a later phase)
 *        publishing preparation      5   (a later phase)
 *        launch preparation         10   (a later phase)
 *
 *    The three unbuilt stages are declared here rather than left implicit,
 *    so the bar never presents an unwritten book as nearly finished: a
 *    project with a fully drafted and approved manuscript lands at 75, not
 *    100, which is the honest number.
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

/** Stages that exist in the journey but are not built yet. */
export const EDITING_POINTS = 10;
export const PUBLISHING_POINTS = 5;
export const LAUNCH_POINTS = 10;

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
}

export const EMPTY_AI_PROGRESS: AiProgressState = {
  positioningAccepted: false,
  titleSelected: false,
  outlineStatus: "none",
  writingCompletion: 0,
};

/** Overall points (0–55) contributed by the AI positioning through writing stages. */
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
  return positioning + title + outline + completion * CHAPTER_WRITING_POINTS;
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
 * Overall project progress, 0–100. Planning contributes at most 20 and the
 * AI stages — positioning, title, outline, and chapter writing — at most 55
 * more, so a fully drafted manuscript reads 75 and the remaining 25 belongs
 * to editing, publishing preparation, and launch. Callers without AI state
 * (e.g. pure-planning paths) may omit it and get planning-only progress.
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
