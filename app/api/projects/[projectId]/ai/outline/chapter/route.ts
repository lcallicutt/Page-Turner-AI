import { regenerateOutlineChapter } from "@/lib/ai/features";
import { regenerateChapterSchema } from "@/lib/validations/ai";
import { NextResponse } from "next/server";
import { handleGeneration } from "../../shared";

/**
 * Regenerate one chapter of the current outline into a new version,
 * leaving every other chapter untouched.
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
    body = null;
  }
  const parsed = regenerateChapterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false as const, error: "Invalid request." },
      { status: 400 },
    );
  }

  return handleGeneration(projectId, async (id, userId) => {
    const { version } = await regenerateOutlineChapter(
      id,
      userId,
      parsed.data.chapterIndex,
      parsed.data.instructions?.trim() || null,
    );
    return { version };
  });
}
