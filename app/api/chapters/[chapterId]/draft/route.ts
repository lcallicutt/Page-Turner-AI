import { z } from "zod";
import { generateChapterDraft } from "@/lib/ai/chapter-features";
import { MANUSCRIPT_LIMITS } from "@/lib/validations/manuscript";
import { handleChapterGeneration, readJsonBody } from "../shared";

const bodySchema = z.object({
  instructions: z.string().trim().max(MANUSCRIPT_LIMITS.instructions).optional(),
  /**
   * The version the editor is showing. Threaded into the write so a draft
   * that finishes after the author edited does not discard that edit.
   */
  expectedVersion: z.number().int().min(0).nullish(),
});

/** Draft a whole chapter for an owned chapter. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  const body = bodySchema.safeParse(await readJsonBody(request));

  return handleChapterGeneration(chapterId, async (chapter, userId) => {
    const result = await generateChapterDraft(chapter.id, userId, {
      instructions: body.success ? (body.data.instructions ?? null) : null,
      expectedVersion: body.success ? (body.data.expectedVersion ?? null) : null,
    });
    return result;
  });
}
