import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  manuscriptReviewRuns,
  manuscriptStyleSheets,
  manuscripts,
  writingProfiles,
} from "@/db/schema";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { runStructuredGeneration } from "@/lib/ai/generation-service";
import {
  buildChapterDigestPrompt,
  buildReviewPrompt,
  CHAPTER_DIGEST_PROMPT_VERSION,
  REVIEW_PROMPT_VERSIONS,
  type ReviewKind,
} from "@/lib/ai/prompts/review";
import {
  chapterDigestSchema,
  filterUsableFindings,
  reviewOutputSchema,
  type ReviewFindingOutput,
} from "@/lib/ai/schemas/review";
import { getAiProvider } from "@/lib/ai/provider";
import { assembleManuscript } from "./assemble-manuscript";
import type { DocumentSection } from "./document-types";
import { blocksToPlainText } from "./parse-blocks";
import {
  needsDigestStrategy,
  planReviewBatches,
  type ReviewBatch,
} from "./review-batching";
import { completeReviewRun, saveAiFindings, startReviewRun } from "./findings-service";

/**
 * The AI manuscript review runtime.
 *
 * This is where the prompts, the batching plan, and the generation
 * gateway meet. Four properties are load-bearing:
 *
 * 1. **A run never claims coverage it did not have.** `chapterScope` is
 *    recorded from the sections actually sent to the provider, not from
 *    the model's own `chapters_reviewed` — a model that hallucinated
 *    reading chapter 9 must not be able to write that into the audit row.
 *
 * 2. **A partial run is recorded as partial.** If batch three of five
 *    fails, the findings from batches one and two are kept and the run is
 *    marked `partial` with the chapters it genuinely covered. Throwing
 *    away good findings because a later request timed out would be worse
 *    for the author, and silently calling it "completed" would be a lie.
 *
 * 3. **Findings are filtered before they are stored.** A finding quoting
 *    text that is not in the manuscript cannot be located, so it is
 *    dropped rather than shown.
 *
 * 4. **Nothing here edits the book.** The output is rows in
 *    `manuscript_findings`, which the author acts on in the editor.
 */

export interface RunReviewInput {
  projectId: string;
  userId: string;
  reviewType: ReviewKind;
  /** Empty or omitted means the whole manuscript. */
  chapterIds?: string[];
  instructions?: string | null;
}

export type RunReviewOutcome =
  | { kind: "not-found" }
  | { kind: "no-content" }
  | {
      kind: "reviewed";
      runId: string;
      status: "completed" | "partial";
      findingCount: number;
      dropped: number;
      batchCount: number;
      chaptersCovered: number;
      totalChapters: number;
      summary: string;
    };

/** Model severities are a subset of ours; `blocking` is never among them. */
const SEVERITY_TITLES: Record<string, string> = {
  "repeated-phrase": "Repeated phrasing",
  "repeated-concept": "An idea covered more than once",
  "inconsistent-term": "Inconsistent terminology",
  "inconsistent-capitalization": "Inconsistent capitalization",
  "missing-transition": "A jump between ideas",
  "weak-opening": "The opening could work harder",
  "weak-conclusion": "The ending could land better",
  "missing-key-point": "A promised point is missing",
  "reading-level-warning": "Pitched away from your reader",
  "tone-inconsistency": "The tone shifts here",
  "point-of-view-inconsistency": "The person shifts here",
  "possible-grammar-issue": "Possible grammar issue",
  "possible-clarity-issue": "Possible clarity issue",
  "possible-flow-issue": "Possible flow issue",
  "unsupported-claim": "A claim you may want to support",
  "source-needed": "A source would strengthen this",
  other: "Worth a look",
};

export async function runManuscriptReview(
  input: RunReviewInput,
): Promise<RunReviewOutcome> {
  const { projectId, userId, reviewType } = input;

  const project = await findOwnedProject(projectId, userId);
  if (!project) return { kind: "not-found" };

  const manuscript = await findManuscript(projectId, userId);
  if (!manuscript) return { kind: "not-found" };

  const assembled = await assembleManuscript(projectId, userId);
  if (!assembled) return { kind: "not-found" };

  const allChapters = assembled.document.sections.filter(
    (section) => section.role === "chapter",
  );

  // A requested chapter is only honoured if it is one of this author's
  // own chapters, so an id from elsewhere selects nothing rather than
  // reaching into another book.
  const requested = new Set(input.chapterIds ?? []);
  const scope =
    requested.size > 0
      ? allChapters.filter((section) => section.sourceId && requested.has(section.sourceId))
      : allChapters;

  const withContent = scope.filter(
    (section) => blocksToPlainText(section.blocks).trim().length > 0,
  );
  if (withContent.length === 0) return { kind: "no-content" };

  const db = getDb();
  const [profile] = await db
    .select()
    .from(writingProfiles)
    .where(and(eq(writingProfiles.projectId, projectId), eq(writingProfiles.userId, userId)))
    .limit(1);
  const [styleSheet] = await db
    .select()
    .from(manuscriptStyleSheets)
    .where(
      and(
        eq(manuscriptStyleSheets.manuscriptId, manuscript.id),
        eq(manuscriptStyleSheets.userId, userId),
      ),
    )
    .limit(1);

  const batches = planReviewBatches(withContent);

  // Cross-chapter passes need to know about chapters they were not given
  // in full. Digests make that possible without sending the whole book
  // twice, and are only produced when the book does not fit in one pass.
  const crossChapter = reviewType === "consistency" || reviewType === "repetition";
  const digests =
    crossChapter && needsDigestStrategy(withContent)
      ? await buildDigests(projectId, userId, project, withContent)
      : [];

  const runId = await startReviewRun({
    manuscriptId: manuscript.id,
    projectId,
    userId,
    reviewType,
    provider: getAiProvider().name,
    promptVersion: REVIEW_PROMPT_VERSIONS[reviewType],
    // Recorded up front from what will be sent, and narrowed below if a
    // batch fails. Never widened.
    chapterScope: withContent.map((section) => section.sourceId).filter(isString),
  });

  const chapterIdByNumber = new Map(
    withContent
      .filter((section) => section.number !== null && section.sourceId)
      .map((section) => [section.number as number, section.sourceId as string]),
  );

  const collected: ReviewFindingOutput[] = [];
  const covered: string[] = [];
  const summaries: string[] = [];
  let dropped = 0;
  let failedBatches = 0;

  for (const batch of batches) {
    try {
      const result = await runBatch({
        projectId,
        userId,
        reviewType,
        project,
        profile: profile ?? null,
        styleSheet: styleSheet ?? null,
        batch,
        digests: digests.filter(
          (digest) => !batch.sections.some((section) => section.number === digest.chapter),
        ),
        totalChapters: allChapters.length,
        instructions: input.instructions ?? null,
        manuscriptText: assembled.plainText,
      });
      collected.push(...result.findings);
      dropped += result.dropped;
      summaries.push(result.summary);
      covered.push(...batch.sections.map((section) => section.sourceId).filter(isString));
    } catch (error) {
      // One failed batch does not discard the findings the others produced.
      // The run is marked partial and its scope narrowed to what it read.
      failedBatches += 1;
      console.error(
        `[manuscript-review] batch failed: ${error instanceof Error ? error.name : "UnknownError"}`,
      );
    }
  }

  if (covered.length === 0) {
    await completeReviewRun(runId, userId, {
      status: "failed",
      batchCount: batches.length,
      errorMessageSafe: "The review could not be completed. Please try again.",
    });
    return {
      kind: "reviewed",
      runId,
      status: "partial",
      findingCount: 0,
      dropped,
      batchCount: batches.length,
      chaptersCovered: 0,
      totalChapters: allChapters.length,
      summary: "The review could not be completed.",
    };
  }

  const rows = collected.map((finding) => ({
    findingType: finding.finding_type,
    severity: finding.severity,
    title: SEVERITY_TITLES[finding.finding_type] ?? SEVERITY_TITLES.other,
    description: finding.explanation,
    originalText: finding.original_text,
    suggestedText: finding.suggested_text,
    locationReference: locationFor(finding),
    chapterId:
      finding.chapter_reference !== null
        ? (chapterIdByNumber.get(finding.chapter_reference) ?? null)
        : null,
    confidence: finding.confidence,
    requiresAuthorJudgment: finding.requires_author_judgment,
  }));

  const saved = await saveAiFindings(
    manuscript.id,
    projectId,
    userId,
    runId,
    null,
    rows,
  );

  const status = failedBatches > 0 ? ("partial" as const) : ("completed" as const);
  await completeReviewRun(runId, userId, {
    status,
    findingCount: saved,
    batchCount: batches.length,
  });

  // Narrow the recorded scope to what was actually read, so a partial run
  // cannot show a coverage figure it did not earn.
  if (failedBatches > 0) {
    await narrowScope(runId, userId, covered);
  }

  await db
    .update(manuscripts)
    .set({ lastReviewedAt: new Date(), editingStatus: "reviewing", updatedAt: new Date() })
    .where(and(eq(manuscripts.id, manuscript.id), eq(manuscripts.userId, userId)));

  return {
    kind: "reviewed",
    runId,
    status,
    findingCount: saved,
    dropped,
    batchCount: batches.length,
    chaptersCovered: covered.length,
    totalChapters: allChapters.length,
    summary: summaries[0] ?? "",
  };
}

function isString(value: string | null): value is string {
  return typeof value === "string";
}

function locationFor(finding: ReviewFindingOutput): string | null {
  const parts: string[] = [];
  if (finding.chapter_reference !== null) parts.push(`Chapter ${finding.chapter_reference}`);
  if (finding.section_reference) parts.push(finding.section_reference);
  return parts.length > 0 ? parts.join(" — ") : null;
}

async function runBatch(params: {
  projectId: string;
  userId: string;
  reviewType: ReviewKind;
  project: Parameters<typeof buildReviewPrompt>[1]["project"];
  profile: Parameters<typeof buildReviewPrompt>[1]["profile"];
  styleSheet: Parameters<typeof buildReviewPrompt>[1]["styleSheet"];
  batch: ReviewBatch;
  digests: { chapter: number; summary: string }[];
  totalChapters: number;
  instructions: string | null;
  manuscriptText: string;
}): Promise<{ findings: ReviewFindingOutput[]; dropped: number; summary: string }> {
  const { system, user } = buildReviewPrompt(params.reviewType, {
    project: params.project,
    profile: params.profile,
    styleSheet: params.styleSheet,
    sections: params.batch.sections,
    digests: params.digests,
    totalChapters: params.totalChapters,
    instructions: params.instructions,
  });

  const outcome = await runStructuredGeneration({
    userId: params.userId,
    projectId: params.projectId,
    kind: "manuscript-review",
    promptVersion: REVIEW_PROMPT_VERSIONS[params.reviewType],
    system,
    user,
    schema: reviewOutputSchema,
    // The gateway's persist step is where a generation is judged usable.
    // Filtering here means a review that produced nothing locatable is
    // still recorded honestly rather than counted as a clean bill.
    persist: async (output) => {
      const { kept, dropped } = filterUsableFindings(output.findings, params.manuscriptText);
      return { kept, dropped, summary: output.review_summary };
    },
  });

  return {
    findings: outcome.persisted.kept,
    dropped: outcome.persisted.dropped,
    summary: outcome.persisted.summary,
  };
}

/**
 * Digest every chapter once, so a cross-chapter pass can reason about
 * chapters it was not given in full.
 *
 * A digest that fails is skipped rather than fatal: a consistency review
 * with eleven of twelve digests is still useful, and the prompt states
 * which chapters it saw only in summary.
 */
async function buildDigests(
  projectId: string,
  userId: string,
  project: Parameters<typeof buildChapterDigestPrompt>[0]["project"],
  sections: DocumentSection[],
): Promise<{ chapter: number; summary: string }[]> {
  const digests: { chapter: number; summary: string }[] = [];

  for (const section of sections) {
    if (section.number === null) continue;
    try {
      const { system, user } = buildChapterDigestPrompt({ project, section });
      const outcome = await runStructuredGeneration({
        userId,
        projectId,
        kind: "chapter-digest",
        targetId: section.sourceId,
        promptVersion: CHAPTER_DIGEST_PROMPT_VERSION,
        system,
        user,
        schema: chapterDigestSchema,
        persist: async (output) => output,
      });
      digests.push({
        // The chapter number we sent, not the one the model echoed back.
        chapter: section.number,
        summary: outcome.persisted.summary,
      });
    } catch (error) {
      console.error(
        `[manuscript-review] digest failed: ${error instanceof Error ? error.name : "UnknownError"}`,
      );
    }
  }

  return digests;
}

async function narrowScope(
  runId: string,
  userId: string,
  covered: string[],
): Promise<void> {
  await getDb()
    .update(manuscriptReviewRuns)
    .set({ chapterScope: covered })
    .where(and(eq(manuscriptReviewRuns.id, runId), eq(manuscriptReviewRuns.userId, userId)));
}
