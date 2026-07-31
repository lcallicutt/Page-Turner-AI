import { describe, expect, it } from "vitest";

import {
  CHAPTER_WRITING_POINTS,
  EDITING_POINTS,
  EDITING_WEIGHTS,
  EMPTY_EDITING_PROGRESS,
  LAUNCH_POINTS,
  OUTLINE_APPROVED_POINTS,
  PLANNING_SHARE_OF_PROJECT,
  POSITIONING_POINTS,
  PUBLISHING_POINTS,
  TITLE_POINTS,
  calculateAiPoints,
  calculateEditingCompletion,
  calculateProjectProgress,
  type EditingProgressState,
} from "@/lib/planning/progress";
import { makeChapters, makeFullyAnsweredPlan } from "./factories";

const completePlan = makeFullyAnsweredPlan({ planningCompletedAt: new Date() });
const completeChapters = makeChapters(5, { keyPoints: ["p"], readerOutcome: "o" });

const allDone: EditingProgressState = {
  reviewRun: true,
  findingsReviewed: true,
  blockingResolved: true,
  frontMatterReady: true,
  backMatterReady: true,
  formattingConfigured: true,
  previewed: true,
  exportedSuccessfully: true,
};

describe("editing weights", () => {
  it("sum to exactly 1", () => {
    const total = Object.values(EDITING_WEIGHTS).reduce((sum, w) => sum + w, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it("weight reviewing and resolving above generating a file", () => {
    // Exporting an unreviewed manuscript is not the same as finishing one.
    const reviewWork =
      EDITING_WEIGHTS.reviewStarted +
      EDITING_WEIGHTS.issuesReviewed +
      EDITING_WEIGHTS.revisionsResolved;
    expect(reviewWork).toBeGreaterThan(EDITING_WEIGHTS.exported);
    expect(reviewWork).toBeCloseTo(0.5, 10);
  });
});

describe("calculateEditingCompletion", () => {
  it("is zero before anything happens", () => {
    expect(calculateEditingCompletion(EMPTY_EDITING_PROGRESS)).toBe(0);
  });

  it("is exactly 1 when every step is done", () => {
    expect(calculateEditingCompletion(allDone)).toBe(1);
  });

  it("credits each step independently", () => {
    expect(
      calculateEditingCompletion({ ...EMPTY_EDITING_PROGRESS, reviewRun: true }),
    ).toBeCloseTo(EDITING_WEIGHTS.reviewStarted, 10);
    expect(
      calculateEditingCompletion({ ...EMPTY_EDITING_PROGRESS, exportedSuccessfully: true }),
    ).toBeCloseTo(EDITING_WEIGHTS.exported, 10);
  });

  it("gives an export alone only a tenth of the stage", () => {
    const exportOnly = calculateEditingCompletion({
      ...EMPTY_EDITING_PROGRESS,
      exportedSuccessfully: true,
    });
    expect(exportOnly).toBeLessThan(0.15);
  });

  it("never exceeds 1", () => {
    expect(calculateEditingCompletion(allDone)).toBeLessThanOrEqual(1);
  });
});

describe("project progress with editing", () => {
  const throughWriting = {
    positioningAccepted: true,
    titleSelected: true,
    outlineStatus: "approved" as const,
    writingCompletion: 1,
  };

  it("lands at 85 when everything through export is done", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      ...throughWriting,
      editingCompletion: 1,
    });
    expect(progress).toBe(
      Math.round(
        100 * PLANNING_SHARE_OF_PROJECT +
          POSITIONING_POINTS +
          TITLE_POINTS +
          OUTLINE_APPROVED_POINTS +
          CHAPTER_WRITING_POINTS +
          EDITING_POINTS,
      ),
    );
    expect(progress).toBe(85);
  });

  it("leaves the last 15 for publishing and launch", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      ...throughWriting,
      editingCompletion: 1,
    });
    // Exporting a file is not publishing a book, and the number says so.
    expect(100 - progress).toBe(PUBLISHING_POINTS + LAUNCH_POINTS);
    expect(100 - progress).toBe(15);
  });

  it("still lands at 75 with a written manuscript and no editing", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      ...throughWriting,
      editingCompletion: 0,
    });
    expect(progress).toBe(75);
  });

  it("clamps an editing figure outside 0-1 rather than trusting it", () => {
    expect(
      calculateAiPoints({
        positioningAccepted: false,
        titleSelected: false,
        outlineStatus: "none",
        editingCompletion: 99,
      }),
    ).toBe(EDITING_POINTS);

    expect(
      calculateAiPoints({
        positioningAccepted: false,
        titleSelected: false,
        outlineStatus: "none",
        editingCompletion: -5,
      }),
    ).toBe(0);
  });

  it("treats a missing editing figure as no editing done", () => {
    expect(
      calculateAiPoints({
        positioningAccepted: false,
        titleSelected: false,
        outlineStatus: "none",
        writingCompletion: 1,
      }),
    ).toBe(CHAPTER_WRITING_POINTS);
  });

  it("moves monotonically as editing steps complete", () => {
    const at = (state: Partial<EditingProgressState>) =>
      calculateProjectProgress(completePlan, completeChapters, {
        ...throughWriting,
        editingCompletion: calculateEditingCompletion({ ...EMPTY_EDITING_PROGRESS, ...state }),
      });

    const none = at({});
    const reviewed = at({ reviewRun: true });
    const resolved = at({ reviewRun: true, findingsReviewed: true, blockingResolved: true });
    const everything = at(allDone);

    expect(none).toBeLessThanOrEqual(reviewed);
    expect(reviewed).toBeLessThan(resolved);
    expect(resolved).toBeLessThan(everything);
  });

  it("never exceeds 100", () => {
    expect(
      calculateProjectProgress(completePlan, completeChapters, {
        ...throughWriting,
        editingCompletion: 1,
      }),
    ).toBeLessThanOrEqual(100);
  });
});
