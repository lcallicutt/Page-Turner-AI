import type { BookPlan, ChapterPlanItem, Project } from "@/db/schema";

/**
 * Test data factories. Everything is synthetic — tests never touch real user
 * accounts or a live database.
 */

let counter = 0;
const nextId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

export function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: nextId(),
    userId: nextId(),
    title: "Test Book",
    internalDescription: null,
    bookType: "nonfiction-ebook",
    status: "planning",
    currentStage: "book-vision",
    progressPercentage: 0,
    selectedTitle: null,
    selectedSubtitle: null,
    aiStage: "not-started",
    outlineStatus: "none",
    outlineApprovedAt: null,
    lastOpenedAt: null,
    archivedAt: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

export function makeBookPlan(overrides: Partial<BookPlan> = {}): BookPlan {
  return {
    id: nextId(),
    projectId: nextId(),
    userId: nextId(),
    whyWriting: null,
    readerTransformation: null,
    primaryProblem: null,
    desiredReaderAction: null,
    personalConnection: null,
    readerAgeRange: null,
    readerOccupation: null,
    readerExperienceLevel: null,
    readerBiggestChallenge: null,
    readerDesiredOutcome: null,
    readerCommonObjections: null,
    readerFears: null,
    readerMotivations: null,
    uniqueAngle: null,
    competingBooks: null,
    bookDifference: null,
    coreBookPromise: null,
    credibilityReason: null,
    targetWordCount: null,
    dailyWordGoal: null,
    weeklyWritingDays: null,
    plannedStartDate: null,
    targetCompletionDate: null,
    preferredWritingTime: null,
    planningCompletedAt: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

/** A plan with every required field answered across all sections. */
export function makeCompletePlan(overrides: Partial<BookPlan> = {}): BookPlan {
  return makeBookPlan({
    whyWriting: "To help first-time managers.",
    readerTransformation: "They lead their first team with confidence.",
    primaryProblem: "New managers get no training.",
    readerExperienceLevel: "beginner",
    readerBiggestChallenge: "Giving difficult feedback.",
    readerDesiredOutcome: "Running effective one-on-ones.",
    uniqueAngle: "Built from 200 real coaching sessions.",
    bookDifference: "Scripts instead of theory.",
    coreBookPromise: "Run your first team without guessing.",
    targetWordCount: 20000,
    dailyWordGoal: 500,
    weeklyWritingDays: 5,
    ...overrides,
  });
}

/** A plan with every field answered, required and optional alike. */
export function makeFullyAnsweredPlan(overrides: Partial<BookPlan> = {}): BookPlan {
  return makeCompletePlan({
    desiredReaderAction: "Run a weekly one-on-one",
    personalConnection: "I coached managers for a decade",
    readerAgeRange: "30–45",
    readerOccupation: "First-time manager",
    readerCommonObjections: ["I don't have time"],
    readerFears: ["Looking incompetent"],
    readerMotivations: ["Career growth"],
    competingBooks: "The Making of a Manager",
    credibilityReason: "Ten years coaching managers",
    plannedStartDate: "2026-02-01",
    targetCompletionDate: "2026-05-01",
    preferredWritingTime: "morning",
    ...overrides,
  });
}

export function makeChapter(overrides: Partial<ChapterPlanItem> = {}): ChapterPlanItem {
  return {
    id: nextId(),
    projectId: nextId(),
    userId: nextId(),
    chapterNumber: 1,
    workingTitle: "Chapter One",
    mainTopic: "Getting started",
    keyPoints: null,
    readerOutcome: null,
    estimatedWordCount: null,
    sortOrder: 0,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

export function makeChapters(count: number, overrides: Partial<ChapterPlanItem> = {}) {
  return Array.from({ length: count }, (_, index) =>
    makeChapter({
      chapterNumber: index + 1,
      sortOrder: index,
      workingTitle: `Chapter ${index + 1}`,
      ...overrides,
    }),
  );
}
