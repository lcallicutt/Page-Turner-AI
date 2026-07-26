import { describe, expect, it } from "vitest";

import {
  calculateWritingPlan,
  compareChapterWordsToTarget,
  daysBetween,
  totalEstimatedChapterWords,
} from "@/lib/planning/writing-plan";

describe("calculateWritingPlan", () => {
  it("derives writing days from target and daily goal", () => {
    const result = calculateWritingPlan({ targetWordCount: 20000, dailyWordGoal: 500 });
    expect(result.estimatedWritingDays).toBe(40);
  });

  it("rounds partial days up so the target is actually reached", () => {
    const result = calculateWritingPlan({ targetWordCount: 1001, dailyWordGoal: 500 });
    expect(result.estimatedWritingDays).toBe(3);
  });

  it("computes weekly output and calendar span", () => {
    const result = calculateWritingPlan({
      targetWordCount: 20000,
      dailyWordGoal: 500,
      weeklyWritingDays: 5,
    });
    expect(result.estimatedWeeklyWords).toBe(2500);
    // 40 writing days at 5 days a week = 8 weeks = 56 calendar days.
    expect(result.estimatedCalendarDays).toBe(56);
  });

  it("reports a schedule that fits", () => {
    const result = calculateWritingPlan({
      targetWordCount: 10000,
      dailyWordGoal: 500,
      weeklyWritingDays: 5,
      plannedStartDate: "2026-01-01",
      targetCompletionDate: "2026-06-01",
    });
    expect(result.fitsSchedule).toBe(true);
    expect(result.suggestedDailyWordGoal).toBeNull();
  });

  it("suggests a higher daily goal when the window is too short", () => {
    const result = calculateWritingPlan({
      targetWordCount: 30000,
      dailyWordGoal: 300,
      weeklyWritingDays: 3,
      plannedStartDate: "2026-01-01",
      targetCompletionDate: "2026-02-01",
    });
    expect(result.fitsSchedule).toBe(false);
    expect(result.suggestedDailyWordGoal).toBeGreaterThan(300);
  });

  it("returns nulls rather than guessing when inputs are missing", () => {
    const result = calculateWritingPlan({});
    expect(result.estimatedWritingDays).toBeNull();
    expect(result.fitsSchedule).toBeNull();
  });

  it("ignores zero and negative values", () => {
    const result = calculateWritingPlan({ targetWordCount: 0, dailyWordGoal: -5 });
    expect(result.estimatedWritingDays).toBeNull();
  });
});

describe("daysBetween", () => {
  it("counts calendar days between two dates", () => {
    expect(daysBetween("2026-01-01", "2026-01-31")).toBe(30);
  });

  it("is zero for the same day", () => {
    expect(daysBetween("2026-01-01", "2026-01-01")).toBe(0);
  });

  it("is negative when the end precedes the start", () => {
    expect(daysBetween("2026-02-01", "2026-01-01")).toBeLessThan(0);
  });

  it("returns null for missing or invalid dates", () => {
    expect(daysBetween(null, "2026-01-01")).toBeNull();
    expect(daysBetween("not-a-date", "2026-01-01")).toBeNull();
  });
});

describe("chapter word totals", () => {
  it("sums estimates and ignores blanks", () => {
    const chapters = [
      { estimatedWordCount: 2000 },
      { estimatedWordCount: null },
      { estimatedWordCount: 3000 },
    ];
    expect(totalEstimatedChapterWords(chapters)).toBe(5000);
  });

  it("is zero for no chapters", () => {
    expect(totalEstimatedChapterWords([])).toBe(0);
    expect(totalEstimatedChapterWords(null)).toBe(0);
  });

  it("flags a significant gap against the book target", () => {
    const result = compareChapterWordsToTarget(20000, [{ estimatedWordCount: 5000 }]);
    expect(result.difference).toBe(-15000);
    expect(result.isSignificant).toBe(true);
  });

  it("does not flag a small difference", () => {
    const result = compareChapterWordsToTarget(20000, [{ estimatedWordCount: 19000 }]);
    expect(result.isSignificant).toBe(false);
  });

  it("stays quiet when there is nothing to compare", () => {
    expect(
      compareChapterWordsToTarget(null, [{ estimatedWordCount: 1000 }]).isSignificant,
    ).toBe(false);
    expect(compareChapterWordsToTarget(20000, []).isSignificant).toBe(false);
  });
});
