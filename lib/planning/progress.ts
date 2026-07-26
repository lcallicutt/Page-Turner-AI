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
 *    journey has come. Planning is only the first quarter of that journey,
 *    so a fully completed plan yields 25, never 100.
 */
export const PLANNING_SHARE_OF_PROJECT = 0.25;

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
 * Overall project progress, 0–100. Planning contributes at most 25 so a
 * finished plan never presents the whole ebook as complete.
 */
export function calculateProjectProgress(plan: PlanInput, chapters: ChaptersInput): number {
  return Math.round(calculatePlanningProgress(plan, chapters) * PLANNING_SHARE_OF_PROJECT);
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
