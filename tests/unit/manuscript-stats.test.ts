import { describe, expect, it } from "vitest";

import {
  APPROVAL_SHARE_OF_CHAPTER,
  DRAFT_SHARE_OF_CHAPTER,
  calculateManuscriptStats,
  calculateWritingCompletion,
  formatWordCount,
} from "@/lib/manuscript/stats";
import {
  CHAPTER_WRITING_POINTS,
  OUTLINE_APPROVED_POINTS,
  PLANNING_SHARE_OF_PROJECT,
  POSITIONING_POINTS,
  TITLE_POINTS,
  calculateAiPoints,
  calculateProjectProgress,
} from "@/lib/planning/progress";
import { makeChapters, makeFullyAnsweredPlan } from "./factories";

type ChapterStatus = "not-started" | "drafting" | "drafted" | "in-review" | "approved";
type Chapter = { wordCount: number; status: ChapterStatus };

function chapters(...specs: [number, ChapterStatus][]): Chapter[] {
  return specs.map(([wordCount, status]) => ({ wordCount, status }));
}

describe("calculateManuscriptStats", () => {
  it("totals words across chapters", () => {
    const stats = calculateManuscriptStats(
      chapters([1200, "drafted"], [800, "drafting"], [0, "not-started"]),
      20000,
    );
    expect(stats.totalWords).toBe(2000);
    expect(stats.chapterCount).toBe(3);
  });

  it("counts a chapter as drafted once it is drafted, in review, or approved", () => {
    const stats = calculateManuscriptStats(
      chapters([1, "drafted"], [1, "in-review"], [1, "approved"], [1, "drafting"]),
      null,
    );
    expect(stats.draftedCount).toBe(3);
    expect(stats.approvedCount).toBe(1);
  });

  it("counts a chapter as started once it has any words", () => {
    const stats = calculateManuscriptStats(chapters([5, "drafting"], [0, "not-started"]), null);
    expect(stats.startedCount).toBe(1);
  });

  it("reports null word progress when there is no target", () => {
    expect(calculateManuscriptStats(chapters([500, "drafted"]), null).wordProgress).toBeNull();
    expect(calculateManuscriptStats(chapters([500, "drafted"]), 0).wordProgress).toBeNull();
  });

  it("caps word progress at 1 when the author overshoots the target", () => {
    const stats = calculateManuscriptStats(chapters([30000, "drafted"]), 20000);
    expect(stats.wordProgress).toBe(1);
  });

  it("handles an empty manuscript without dividing by zero", () => {
    const stats = calculateManuscriptStats([], 20000);
    expect(stats.chapterCount).toBe(0);
    expect(stats.draftProgress).toBe(0);
    expect(stats.approvalProgress).toBe(0);
    expect(stats.totalWords).toBe(0);
  });
});

describe("calculateWritingCompletion", () => {
  it("is zero for a manuscript with no chapters", () => {
    expect(calculateWritingCompletion(calculateManuscriptStats([], null))).toBe(0);
  });

  it("is zero before anything is drafted", () => {
    const stats = calculateManuscriptStats(
      chapters([0, "not-started"], [0, "not-started"]),
      null,
    );
    expect(calculateWritingCompletion(stats)).toBe(0);
  });

  it("credits drafting before approval, so a drafted book is not stuck at zero", () => {
    const stats = calculateManuscriptStats(chapters([1, "drafted"], [1, "drafted"]), null);
    expect(calculateWritingCompletion(stats)).toBeCloseTo(DRAFT_SHARE_OF_CHAPTER, 5);
  });

  it("reaches exactly 1 only when every chapter is approved", () => {
    const stats = calculateManuscriptStats(chapters([1, "approved"], [1, "approved"]), null);
    expect(calculateWritingCompletion(stats)).toBeCloseTo(
      DRAFT_SHARE_OF_CHAPTER + APPROVAL_SHARE_OF_CHAPTER,
      5,
    );
    expect(calculateWritingCompletion(stats)).toBe(1);
  });

  it("moves monotonically as chapters advance", () => {
    const nothing = calculateWritingCompletion(
      calculateManuscriptStats(chapters([0, "not-started"], [0, "not-started"]), null),
    );
    const half = calculateWritingCompletion(
      calculateManuscriptStats(chapters([1, "drafted"], [0, "not-started"]), null),
    );
    const drafted = calculateWritingCompletion(
      calculateManuscriptStats(chapters([1, "drafted"], [1, "drafted"]), null),
    );
    const approved = calculateWritingCompletion(
      calculateManuscriptStats(chapters([1, "approved"], [1, "approved"]), null),
    );
    expect(nothing).toBeLessThan(half);
    expect(half).toBeLessThan(drafted);
    expect(drafted).toBeLessThan(approved);
  });
});

describe("project progress with chapter writing", () => {
  const completePlan = makeFullyAnsweredPlan({ planningCompletedAt: new Date() });
  const completeChapters = makeChapters(5, { keyPoints: ["p"], readerOutcome: "o" });

  it("lands at 75 with everything through an approved manuscript", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
      writingCompletion: 1,
    });
    expect(progress).toBe(
      Math.round(
        100 * PLANNING_SHARE_OF_PROJECT +
          POSITIONING_POINTS +
          TITLE_POINTS +
          OUTLINE_APPROVED_POINTS +
          CHAPTER_WRITING_POINTS,
      ),
    );
    expect(progress).toBe(75);
  });

  it("leaves the last 25 points for editing, publishing, and launch", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
      writingCompletion: 1,
    });
    expect(progress).toBeLessThan(100);
    expect(100 - progress).toBe(25);
  });

  it("still lands at 45 with an approved outline and no writing", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
      writingCompletion: 0,
    });
    expect(progress).toBe(45);
  });

  it("clamps a completion figure outside 0–1 rather than trusting it", () => {
    const inflated = calculateAiPoints({
      positioningAccepted: false,
      titleSelected: false,
      outlineStatus: "none",
      writingCompletion: 99,
    });
    expect(inflated).toBe(CHAPTER_WRITING_POINTS);

    const negative = calculateAiPoints({
      positioningAccepted: false,
      titleSelected: false,
      outlineStatus: "none",
      writingCompletion: -5,
    });
    expect(negative).toBe(0);
  });

  it("treats a missing completion figure as no writing done", () => {
    expect(
      calculateAiPoints({
        positioningAccepted: false,
        titleSelected: false,
        outlineStatus: "none",
      }),
    ).toBe(0);
  });

  it("never exceeds 100", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
      writingCompletion: 1,
    });
    expect(progress).toBeLessThanOrEqual(100);
  });
});

describe("formatWordCount", () => {
  it("groups thousands", () => {
    expect(formatWordCount(1234)).toBe("1,234");
    expect(formatWordCount(0)).toBe("0");
  });

  it("never shows a negative count", () => {
    expect(formatWordCount(-5)).toBe("0");
  });
});
