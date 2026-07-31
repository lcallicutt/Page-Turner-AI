import { runAiReviewSchema } from "@/lib/validations/review";
import { runManuscriptReview } from "@/lib/manuscript/review-service";
import { generationFailure, handleGeneration } from "../shared";

/**
 * Run an AI review over an owned manuscript.
 *
 * A route handler rather than a server action, so it shares the
 * generation gateway's usage accounting, duplicate-request lock, and
 * error mapping with every other AI feature. Ownership is checked twice:
 * once by `handleGeneration` before any work, and again inside the review
 * service, whose every query carries the owner's id.
 *
 * The response reports what the run actually covered — how many chapters,
 * in how many passes, and whether it finished. A batched review that says
 * "completed" without saying it read 8 of 12 chapters would be worse than
 * no review at all, because the author would trust it.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return generationFailure("That request could not be read.", 400);
  }

  // Validated against the *path* project id, so a body naming a different
  // project cannot redirect the run.
  const parsed = runAiReviewSchema.safeParse({
    ...(typeof body === "object" && body !== null ? body : {}),
    projectId,
  });
  if (!parsed.success) {
    return generationFailure("That review request was not valid.", 400);
  }
  const input = parsed.data;

  // A box rather than a plain `let`: TypeScript narrows a variable that a
  // closure assigns to as never-assigned, so the outcome is carried out on
  // a property instead.
  const terminal: { value: { message: string; status: number } | null } = { value: null };

  const response = await handleGeneration(projectId, async (id, userId) => {
    const outcome = await runManuscriptReview({
      projectId: id,
      userId,
      reviewType: input.reviewType,
      chapterIds: input.chapterIds,
      instructions: input.instructions ?? null,
    });

    if (outcome.kind === "not-found") {
      terminal.value = { message: "That manuscript could not be found.", status: 404 };
      return null;
    }
    if (outcome.kind === "no-content") {
      terminal.value = {
        message: "There is nothing written to review yet. Draft a chapter first.",
        status: 400,
      };
      return null;
    }

    return {
      runId: outcome.runId,
      status: outcome.status,
      findingCount: outcome.findingCount,
      dropped: outcome.dropped,
      batchCount: outcome.batchCount,
      chaptersCovered: outcome.chaptersCovered,
      totalChapters: outcome.totalChapters,
      summary: outcome.summary,
    };
  });

  return terminal.value
    ? generationFailure(terminal.value.message, terminal.value.status)
    : response;
}
