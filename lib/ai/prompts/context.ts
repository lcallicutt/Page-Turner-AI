import type { BookPlan, ChapterPlanItem, Project } from "@/db/schema";
import { joinBlocks, userDataBlock } from "../safety";

/**
 * Shared assembly of the author's planning answers into delimited,
 * sanitized data blocks. Prompt templates compose from these so every
 * template treats user content identically — as data, never instructions.
 */

export function bookIdentityBlocks(project: Project, plan: BookPlan | null): string {
  return joinBlocks([
    userDataBlock("working title", project.title),
    userDataBlock("book type", project.bookType),
    userDataBlock("why the author is writing this book", plan?.whyWriting),
    userDataBlock("reader transformation", plan?.readerTransformation),
    userDataBlock("primary problem the book solves", plan?.primaryProblem),
    userDataBlock("desired reader action", plan?.desiredReaderAction),
    userDataBlock("author's personal connection", plan?.personalConnection),
  ]);
}

export function readerAvatarBlocks(plan: BookPlan | null): string {
  return joinBlocks([
    userDataBlock("reader age range", plan?.readerAgeRange),
    userDataBlock("reader occupation", plan?.readerOccupation),
    userDataBlock("reader experience level", plan?.readerExperienceLevel),
    userDataBlock("reader biggest challenge", plan?.readerBiggestChallenge),
    userDataBlock("reader desired outcome", plan?.readerDesiredOutcome),
    userDataBlock("reader common objections", plan?.readerCommonObjections),
    userDataBlock("reader fears", plan?.readerFears),
    userDataBlock("reader motivations", plan?.readerMotivations),
  ]);
}

export function positioningBlocks(plan: BookPlan | null): string {
  return joinBlocks([
    userDataBlock("author's unique angle", plan?.uniqueAngle),
    userDataBlock("competing books", plan?.competingBooks),
    userDataBlock("how this book differs", plan?.bookDifference),
    userDataBlock("core book promise", plan?.coreBookPromise),
    userDataBlock("author's credibility reason", plan?.credibilityReason),
  ]);
}

export function chapterPlanBlocks(chapters: ChapterPlanItem[]): string {
  const rows = chapters
    .filter((c) => (c.workingTitle ?? "").trim() || (c.mainTopic ?? "").trim())
    .map((c, index) => {
      const parts = [
        `Chapter ${index + 1}: ${c.workingTitle ?? "(untitled)"}`,
        c.mainTopic ? `Topic: ${c.mainTopic}` : "",
        c.keyPoints?.length ? `Key points: ${c.keyPoints.join("; ")}` : "",
        c.readerOutcome ? `Reader outcome: ${c.readerOutcome}` : "",
      ];
      return parts.filter(Boolean).join("\n");
    });
  if (rows.length === 0) return "";
  return userDataBlock("author's planned chapters", rows.join("\n\n"), 12000);
}

export function selectedTitleBlocks(project: Project): string {
  return joinBlocks([
    userDataBlock("selected title", project.selectedTitle),
    userDataBlock("selected subtitle", project.selectedSubtitle),
  ]);
}

export function writingTargetBlocks(plan: BookPlan | null): string {
  return joinBlocks([userDataBlock("target word count", plan?.targetWordCount)]);
}
