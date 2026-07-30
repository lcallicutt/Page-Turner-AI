import { generateSelectionEdit } from "@/lib/ai/chapter-features";
import { editSelectionSchema } from "@/lib/validations/manuscript";
import { handleChapterGeneration, readJsonBody } from "../shared";

/**
 * Propose an AI edit to a passage the author highlighted.
 *
 * The response is a *suggestion*. Nothing reaches the manuscript here: the
 * author reads the proposal beside their original and, if they want it,
 * accepts it through the ordinary chapter save with its version check.
 * There is no endpoint that applies an AI edit directly.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  const raw = await readJsonBody(request);

  return handleChapterGeneration(chapterId, async (chapter, userId) => {
    // The chapter id is taken from the verified route parameter, not from
    // the body — a body naming a different chapter cannot redirect the work.
    const parsed = editSelectionSchema.safeParse({
      ...(typeof raw === "object" && raw !== null ? raw : {}),
      chapterId: chapter.id,
    });
    if (!parsed.success) throw new Error("InvalidRequest");

    return generateSelectionEdit({
      chapterId: chapter.id,
      userId,
      action: parsed.data.action,
      selection: parsed.data.selection,
      instructions: parsed.data.instructions ?? null,
    });
  });
}
