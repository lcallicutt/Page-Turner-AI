import type { BookPlan, ChapterPlanItem } from "@/db/schema";
import type { ChapterDraft } from "@/components/planning/steps/chapter-planner";

/**
 * Map nullable database rows onto the fully-populated shapes the client forms
 * expect. Keeping this in one place means a new column cannot silently arrive
 * in a form as `undefined`.
 */

const text = (value: string | null | undefined) => value ?? "";
const list = (value: string[] | null | undefined) => value ?? [];

export function toBookVisionValues(plan: BookPlan | null, projectTitle: string) {
  return {
    workingTitle: projectTitle,
    whyWriting: text(plan?.whyWriting),
    readerTransformation: text(plan?.readerTransformation),
    primaryProblem: text(plan?.primaryProblem),
    desiredReaderAction: text(plan?.desiredReaderAction),
    personalConnection: text(plan?.personalConnection),
  };
}

export function toReaderAvatarValues(plan: BookPlan | null) {
  return {
    readerAgeRange: text(plan?.readerAgeRange),
    readerOccupation: text(plan?.readerOccupation),
    readerExperienceLevel: text(plan?.readerExperienceLevel),
    readerBiggestChallenge: text(plan?.readerBiggestChallenge),
    readerDesiredOutcome: text(plan?.readerDesiredOutcome),
    readerCommonObjections: list(plan?.readerCommonObjections),
    readerFears: list(plan?.readerFears),
    readerMotivations: list(plan?.readerMotivations),
  };
}

export function toPositioningValues(plan: BookPlan | null) {
  return {
    uniqueAngle: text(plan?.uniqueAngle),
    competingBooks: text(plan?.competingBooks),
    bookDifference: text(plan?.bookDifference),
    coreBookPromise: text(plan?.coreBookPromise),
    credibilityReason: text(plan?.credibilityReason),
  };
}

export function toWritingPlanValues(plan: BookPlan | null) {
  return {
    targetWordCount: plan?.targetWordCount ?? null,
    dailyWordGoal: plan?.dailyWordGoal ?? null,
    weeklyWritingDays: plan?.weeklyWritingDays ?? null,
    plannedStartDate: text(plan?.plannedStartDate),
    targetCompletionDate: text(plan?.targetCompletionDate),
    preferredWritingTime: text(plan?.preferredWritingTime),
  };
}

export function toChapterDrafts(chapters: ChapterPlanItem[]): ChapterDraft[] {
  return chapters.map((chapter) => ({
    workingTitle: text(chapter.workingTitle),
    mainTopic: text(chapter.mainTopic),
    keyPoints: list(chapter.keyPoints),
    readerOutcome: text(chapter.readerOutcome),
    estimatedWordCount: chapter.estimatedWordCount ?? null,
  }));
}
