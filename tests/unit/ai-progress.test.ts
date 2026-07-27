import { describe, expect, it } from "vitest";

import {
  calculateAiPoints,
  calculateProjectProgress,
  EMPTY_AI_PROGRESS,
  OUTLINE_APPROVED_POINTS,
  OUTLINE_DRAFT_POINTS,
  PLANNING_SHARE_OF_PROJECT,
  POSITIONING_POINTS,
  TITLE_POINTS,
} from "@/lib/planning/progress";
import { makeChapters, makeFullyAnsweredPlan } from "./factories";

const completePlan = makeFullyAnsweredPlan({ planningCompletedAt: new Date() });
const completeChapters = makeChapters(5, { keyPoints: ["p"], readerOutcome: "o" });

describe("calculateAiPoints", () => {
  it("is zero before any AI milestone", () => {
    expect(calculateAiPoints(EMPTY_AI_PROGRESS)).toBe(0);
  });

  it("awards points per milestone", () => {
    expect(
      calculateAiPoints({
        positioningAccepted: true,
        titleSelected: false,
        outlineStatus: "none",
      }),
    ).toBe(POSITIONING_POINTS);

    expect(
      calculateAiPoints({
        positioningAccepted: true,
        titleSelected: true,
        outlineStatus: "draft",
      }),
    ).toBe(POSITIONING_POINTS + TITLE_POINTS + OUTLINE_DRAFT_POINTS);
  });

  it("replaces draft credit with approval credit rather than stacking", () => {
    const approved = calculateAiPoints({
      positioningAccepted: false,
      titleSelected: false,
      outlineStatus: "approved",
    });
    expect(approved).toBe(OUTLINE_APPROVED_POINTS);
  });
});

describe("calculateProjectProgress with AI stages", () => {
  it("lands at ≈45 with a complete plan and every AI milestone", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
    });
    expect(progress).toBe(
      Math.round(
        100 * PLANNING_SHARE_OF_PROJECT +
          POSITIONING_POINTS +
          TITLE_POINTS +
          OUTLINE_APPROVED_POINTS,
      ),
    );
    expect(progress).toBe(45);
  });

  it("caps a finished plan without AI work at planning's share", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters);
    expect(progress).toBe(Math.round(100 * PLANNING_SHARE_OF_PROJECT));
  });

  it("gives AI credit even when planning is incomplete", () => {
    const progress = calculateProjectProgress(null, [], {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "none",
    });
    expect(progress).toBe(POSITIONING_POINTS + TITLE_POINTS);
  });

  it("never exceeds 100", () => {
    const progress = calculateProjectProgress(completePlan, completeChapters, {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
    });
    expect(progress).toBeLessThanOrEqual(100);
  });
});
