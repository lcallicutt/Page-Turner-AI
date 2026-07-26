/**
 * Writing-schedule arithmetic. Every number shown to the user comes from
 * these transparent calculations — we describe what the maths implies and
 * never promise that following a plan guarantees a finished book.
 */

export const WORD_COUNT_PRESETS = [5000, 10000, 15000, 20000, 30000] as const;

export type WritingPlanInput = {
  targetWordCount?: number | null;
  dailyWordGoal?: number | null;
  weeklyWritingDays?: number | null;
  plannedStartDate?: string | null;
  targetCompletionDate?: string | null;
};

export type WritingPlanEstimate = {
  /** Writing days needed at the daily goal. */
  estimatedWritingDays: number | null;
  /** Words produced in a full writing week. */
  estimatedWeeklyWords: number | null;
  /** Calendar days needed, accounting for non-writing days. */
  estimatedCalendarDays: number | null;
  /** Calendar days actually available between the two dates. */
  availableCalendarDays: number | null;
  /** True when the schedule fits the available window. */
  fitsSchedule: boolean | null;
  /** Daily goal that would fit the window, when the current one does not. */
  suggestedDailyWordGoal: number | null;
};

function positive(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function daysBetween(start: string | null | undefined, end: string | null | undefined) {
  const startDate = parseDate(start);
  const endDate = parseDate(end);
  if (!startDate || !endDate) return null;
  return Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000);
}

export function calculateWritingPlan(input: WritingPlanInput): WritingPlanEstimate {
  const target = positive(input.targetWordCount);
  const daily = positive(input.dailyWordGoal);
  const weeklyDays = positive(input.weeklyWritingDays);

  const estimatedWritingDays = target && daily ? Math.ceil(target / daily) : null;
  const estimatedWeeklyWords = daily && weeklyDays ? daily * weeklyDays : null;

  const estimatedCalendarDays =
    estimatedWritingDays && weeklyDays
      ? Math.ceil((estimatedWritingDays / weeklyDays) * 7)
      : null;

  const availableCalendarDays = daysBetween(input.plannedStartDate, input.targetCompletionDate);

  const fitsSchedule =
    estimatedCalendarDays !== null && availableCalendarDays !== null
      ? estimatedCalendarDays <= availableCalendarDays
      : null;

  // When the window is too short, work backwards: how many words per writing
  // day would the available time actually require?
  let suggestedDailyWordGoal: number | null = null;
  if (fitsSchedule === false && target && weeklyDays && availableCalendarDays) {
    const availableWritingDays = Math.floor((availableCalendarDays / 7) * weeklyDays);
    suggestedDailyWordGoal =
      availableWritingDays > 0 ? Math.ceil(target / availableWritingDays) : null;
  }

  return {
    estimatedWritingDays,
    estimatedWeeklyWords,
    estimatedCalendarDays,
    availableCalendarDays,
    fitsSchedule,
    suggestedDailyWordGoal,
  };
}

/** Sum of per-chapter estimates, ignoring blanks. */
export function totalEstimatedChapterWords(
  chapters: { estimatedWordCount?: number | null }[] | null | undefined,
): number {
  return (chapters ?? []).reduce(
    (total, chapter) => total + (chapter.estimatedWordCount ?? 0),
    0,
  );
}

/**
 * Compare the chapter estimates against the book target. A gap is flagged as
 * significant past 20% so users get a nudge, never a block.
 */
export function compareChapterWordsToTarget(
  targetWordCount: number | null | undefined,
  chapters: { estimatedWordCount?: number | null }[] | null | undefined,
): { total: number; difference: number | null; isSignificant: boolean } {
  const total = totalEstimatedChapterWords(chapters);
  const target = positive(targetWordCount);
  if (!target || total === 0) {
    return { total, difference: null, isSignificant: false };
  }
  const difference = total - target;
  return {
    total,
    difference,
    isSignificant: Math.abs(difference) / target > 0.2,
  };
}
