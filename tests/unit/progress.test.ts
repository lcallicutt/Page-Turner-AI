import { describe, expect, it } from "vitest";

import {
  calculatePlanningProgress,
  calculateProjectProgress,
  canCompletePlanning,
  countMeaningfulChapters,
  getStepRequirements,
  MIN_CHAPTERS,
  PLANNING_SHARE_OF_PROJECT,
} from "@/lib/planning/progress";
import { PLANNING_STEPS } from "@/lib/planning/steps";
import {
  makeBookPlan,
  makeChapter,
  makeChapters,
  makeCompletePlan,
  makeFullyAnsweredPlan,
} from "./factories";

describe("planning step weights", () => {
  it("sum to 100", () => {
    const total = PLANNING_STEPS.reduce((sum, step) => sum + step.weight, 0);
    expect(total).toBe(100);
  });
});

describe("calculatePlanningProgress", () => {
  it("is 0 for an empty plan", () => {
    expect(calculatePlanningProgress(null, [])).toBe(0);
    expect(calculatePlanningProgress(makeBookPlan(), [])).toBe(0);
  });

  it("increases as sections are filled in", () => {
    const empty = calculatePlanningProgress(makeBookPlan(), []);
    const partial = calculatePlanningProgress(
      makeBookPlan({ whyWriting: "Because", readerTransformation: "Change" }),
      [],
    );
    expect(partial).toBeGreaterThan(empty);
  });

  it("reaches 100 for a fully answered, completed plan", () => {
    const plan = makeFullyAnsweredPlan({
      planningCompletedAt: new Date("2026-02-01T00:00:00Z"),
    });
    const chapters = makeChapters(5, {
      keyPoints: ["A point"],
      readerOutcome: "They can do the thing",
    });

    expect(calculatePlanningProgress(plan, chapters)).toBe(100);
  });

  it("gives partial credit when only the required fields are answered", () => {
    // Optional answers add real planning value, so a required-only plan is
    // deliberately short of 100.
    const plan = makeCompletePlan();
    const progress = calculatePlanningProgress(plan, makeChapters(3));

    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(100);
  });

  it("never exceeds 100", () => {
    const plan = makeCompletePlan({ planningCompletedAt: new Date() });
    const chapters = makeChapters(30, {
      keyPoints: ["Point"],
      readerOutcome: "Outcome",
    });
    expect(calculatePlanningProgress(plan, chapters)).toBeLessThanOrEqual(100);
  });
});

describe("calculateProjectProgress", () => {
  it("caps a finished plan at planning's share of the whole journey", () => {
    const plan = makeFullyAnsweredPlan({ planningCompletedAt: new Date() });
    const chapters = makeChapters(5, { keyPoints: ["p"], readerOutcome: "o" });

    const planning = calculatePlanningProgress(plan, chapters);
    const project = calculateProjectProgress(plan, chapters);

    expect(planning).toBe(100);
    // A complete plan must never present the whole ebook as finished.
    expect(project).toBe(Math.round(100 * PLANNING_SHARE_OF_PROJECT));
    expect(project).toBeLessThan(100);
  });

  it("is 0 when nothing is planned", () => {
    expect(calculateProjectProgress(null, [])).toBe(0);
  });
});

describe("countMeaningfulChapters", () => {
  it("ignores blank placeholder rows", () => {
    const chapters = [
      makeChapter({ workingTitle: "Real chapter", mainTopic: null }),
      makeChapter({ workingTitle: null, mainTopic: "Also real" }),
      makeChapter({ workingTitle: null, mainTopic: null }),
      makeChapter({ workingTitle: "   ", mainTopic: null }),
    ];
    expect(countMeaningfulChapters(chapters)).toBe(2);
  });

  it("handles null and empty inputs", () => {
    expect(countMeaningfulChapters(null)).toBe(0);
    expect(countMeaningfulChapters([])).toBe(0);
  });
});

describe("getStepRequirements", () => {
  it("marks a section done only when its required fields are answered", () => {
    const requirements = getStepRequirements(
      makeBookPlan({ whyWriting: "Because", readerTransformation: "Change" }),
      [],
    );
    // primaryProblem is still missing.
    expect(requirements["book-vision"]).toBe(false);

    const complete = getStepRequirements(
      makeBookPlan({
        whyWriting: "Because",
        readerTransformation: "Change",
        primaryProblem: "The problem",
      }),
      [],
    );
    expect(complete["book-vision"]).toBe(true);
  });

  it("requires the chapter minimum", () => {
    const below = getStepRequirements(makeBookPlan(), makeChapters(MIN_CHAPTERS - 1));
    expect(below["chapter-plan"]).toBe(false);

    const atMinimum = getStepRequirements(makeBookPlan(), makeChapters(MIN_CHAPTERS));
    expect(atMinimum["chapter-plan"]).toBe(true);
  });
});

describe("canCompletePlanning", () => {
  it("is false when any required section is unfinished", () => {
    expect(canCompletePlanning(makeCompletePlan(), makeChapters(2))).toBe(false);
    expect(canCompletePlanning(makeBookPlan(), makeChapters(5))).toBe(false);
  });

  it("is true once every required section is answered", () => {
    expect(canCompletePlanning(makeCompletePlan(), makeChapters(3))).toBe(true);
  });

  it("does not require the summary step itself", () => {
    const plan = makeCompletePlan({ planningCompletedAt: null });
    expect(canCompletePlanning(plan, makeChapters(3))).toBe(true);
  });
});
