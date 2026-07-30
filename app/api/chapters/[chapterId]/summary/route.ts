import { generateChapterSummary } from "@/lib/ai/chapter-features";
import { handleChapterGeneration } from "../shared";

/** Summarize a chapter as it currently stands. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  return handleChapterGeneration(chapterId, async (chapter, userId) =>
    generateChapterSummary(chapter.id, userId),
  );
}
