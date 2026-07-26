import { describe, expect, it } from "vitest";

import {
  bookVisionCompleteSchema,
  chapterPlanSchema,
  planningStepPayloadSchema,
  readerAvatarCompleteSchema,
  writingPlanCompleteSchema,
  writingPlanDraftSchema,
} from "@/lib/validations/planning";
import {
  createProjectSchema,
  deleteProjectSchema,
  LIMITS,
  projectSortSchema,
} from "@/lib/validations/project";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("createProjectSchema", () => {
  it("requires a title", () => {
    const result = createProjectSchema.safeParse({ title: "  ", bookType: "workbook" });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown book type", () => {
    const result = createProjectSchema.safeParse({ title: "Book", bookType: "cookbook" });
    expect(result.success).toBe(false);
  });

  it("does not accept a client-supplied status", () => {
    const result = createProjectSchema.safeParse({
      title: "My Book",
      bookType: "memoir",
      status: "launched",
    });
    // Lifecycle status is server-owned, so it must not survive parsing.
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).not.toHaveProperty("status");
  });

  it("bounds the title length", () => {
    const result = createProjectSchema.safeParse({
      title: "x".repeat(LIMITS.title + 1),
      bookType: "memoir",
    });
    expect(result.success).toBe(false);
  });
});

describe("deleteProjectSchema", () => {
  it("requires a confirmation title", () => {
    const result = deleteProjectSchema.safeParse({
      projectId: VALID_UUID,
      confirmationTitle: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-uuid project id", () => {
    const result = deleteProjectSchema.safeParse({
      projectId: "not-a-uuid",
      confirmationTitle: "Book",
    });
    expect(result.success).toBe(false);
  });
});

describe("writing plan validation", () => {
  it("rejects a daily goal larger than the whole book", () => {
    const result = writingPlanDraftSchema.safeParse({
      targetWordCount: 10000,
      dailyWordGoal: 20000,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["dailyWordGoal"]);
    }
  });

  it("rejects a completion date before the start date", () => {
    const result = writingPlanDraftSchema.safeParse({
      plannedStartDate: "2026-06-01",
      targetCompletionDate: "2026-01-01",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["targetCompletionDate"]);
    }
  });

  it("accepts equal start and completion dates", () => {
    const result = writingPlanDraftSchema.safeParse({
      plannedStartDate: "2026-06-01",
      targetCompletionDate: "2026-06-01",
    });
    expect(result.success).toBe(true);
  });

  it("rejects zero or negative word counts", () => {
    expect(writingPlanDraftSchema.safeParse({ targetWordCount: 0 }).success).toBe(false);
    expect(writingPlanDraftSchema.safeParse({ dailyWordGoal: -100 }).success).toBe(false);
  });

  it("keeps weekly writing days between 1 and 7", () => {
    expect(writingPlanDraftSchema.safeParse({ weeklyWritingDays: 0 }).success).toBe(false);
    expect(writingPlanDraftSchema.safeParse({ weeklyWritingDays: 8 }).success).toBe(false);
    expect(writingPlanDraftSchema.safeParse({ weeklyWritingDays: 7 }).success).toBe(true);
  });

  it("allows an empty draft but not an empty completed plan", () => {
    expect(writingPlanDraftSchema.safeParse({}).success).toBe(true);
    expect(writingPlanCompleteSchema.safeParse({}).success).toBe(false);
  });
});

describe("required-field completion schemas", () => {
  it("book vision needs a title and its three core answers", () => {
    expect(
      bookVisionCompleteSchema.safeParse({
        workingTitle: "My Book",
        whyWriting: "Because",
        readerTransformation: "Change",
      }).success,
    ).toBe(false);

    expect(
      bookVisionCompleteSchema.safeParse({
        workingTitle: "My Book",
        whyWriting: "Because",
        readerTransformation: "Change",
        primaryProblem: "Problem",
      }).success,
    ).toBe(true);
  });

  it("book vision rejects a cleared working title", () => {
    // The form marks the title required, so completion must agree.
    const result = bookVisionCompleteSchema.safeParse({
      workingTitle: "   ",
      whyWriting: "Because",
      readerTransformation: "Change",
      primaryProblem: "Problem",
    });
    expect(result.success).toBe(false);
  });

  it("reader avatar needs challenge, outcome, and experience level", () => {
    expect(
      readerAvatarCompleteSchema.safeParse({
        readerBiggestChallenge: "Hard thing",
        readerDesiredOutcome: "Good thing",
      }).success,
    ).toBe(false);

    expect(
      readerAvatarCompleteSchema.safeParse({
        readerBiggestChallenge: "Hard thing",
        readerDesiredOutcome: "Good thing",
        readerExperienceLevel: "beginner",
      }).success,
    ).toBe(true);
  });
});

describe("chapterPlanSchema", () => {
  it("caps the number of chapters", () => {
    const result = chapterPlanSchema.safeParse({
      projectId: VALID_UUID,
      chapters: Array.from({ length: 31 }, () => ({ workingTitle: "Chapter" })),
    });
    expect(result.success).toBe(false);
  });

  it("accepts an empty chapter list for partial saves", () => {
    const result = chapterPlanSchema.safeParse({ projectId: VALID_UUID, chapters: [] });
    expect(result.success).toBe(true);
  });

  it("rejects negative word counts", () => {
    const result = chapterPlanSchema.safeParse({
      projectId: VALID_UUID,
      chapters: [{ estimatedWordCount: -5 }],
    });
    expect(result.success).toBe(false);
  });
});

describe("planningStepPayloadSchema", () => {
  it("only accepts fields belonging to the named step", () => {
    const result = planningStepPayloadSchema.safeParse({
      step: "book-vision",
      projectId: VALID_UUID,
      // uniqueAngle belongs to positioning; it must not survive parsing.
      values: { whyWriting: "Because", uniqueAngle: "Sneaky" },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.values).not.toHaveProperty("uniqueAngle");
    }
  });

  it("rejects an unknown step", () => {
    const result = planningStepPayloadSchema.safeParse({
      step: "not-a-step",
      projectId: VALID_UUID,
      values: {},
    });
    expect(result.success).toBe(false);
  });
});

describe("projectSortSchema", () => {
  it("falls back to a safe default for unknown values", () => {
    expect(projectSortSchema.parse("nonsense")).toBe("recent");
    expect(projectSortSchema.parse(undefined)).toBe("recent");
  });

  it("accepts the supported sorts", () => {
    expect(projectSortSchema.parse("title")).toBe("title");
    expect(projectSortSchema.parse("progress")).toBe("progress");
  });
});
