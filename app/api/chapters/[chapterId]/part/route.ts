import { z } from "zod";
import { generateChapterPart } from "@/lib/ai/chapter-features";
import { chapterPartSchema, MANUSCRIPT_LIMITS } from "@/lib/validations/manuscript";
import { handleChapterGeneration, readJsonBody } from "../shared";

const bodySchema = z.object({
  part: chapterPartSchema,
  instructions: z.string().trim().max(MANUSCRIPT_LIMITS.instructions).optional(),
});

/**
 * Generate a chapter's introduction, conclusion, or a transition into the
 * next chapter. The passage comes back as a proposal — nothing is written
 * to the manuscript until the author accepts it through an ordinary save.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  const body = bodySchema.safeParse(await readJsonBody(request));

  return handleChapterGeneration(chapterId, async (chapter, userId) => {
    if (!body.success) {
      // The same generic shape as any other bad request; no field detail
      // that would describe our internal schema back to a caller.
      throw new Error("InvalidRequest");
    }
    return generateChapterPart(
      chapter.id,
      userId,
      body.data.part,
      body.data.instructions ?? null,
    );
  });
}
