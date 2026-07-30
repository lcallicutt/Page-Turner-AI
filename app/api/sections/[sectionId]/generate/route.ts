import { NextResponse } from "next/server";
import { z } from "zod";
import { generateChapterSection } from "@/lib/ai/chapter-features";
import { AiError, userMessageForAiError } from "@/lib/ai/errors";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedSection } from "@/lib/db/manuscript";
import { MANUSCRIPT_LIMITS } from "@/lib/validations/manuscript";

/**
 * Draft one section of a chapter.
 *
 * Sections get their own endpoint rather than a query parameter on the
 * chapter route because they are addressed by id: a section is a row the
 * caller owns, not "the section at index N", so reordering during a
 * generation cannot redirect the result at a different section.
 */

const sectionIdSchema = z.uuid();
const bodySchema = z.object({
  instructions: z.string().trim().max(MANUSCRIPT_LIMITS.instructions).optional(),
});

const STATUS_BY_CODE: Partial<Record<AiError["code"], number>> = {
  "usage-limit": 429,
  "rate-limited": 429,
  "duplicate-request": 409,
  timeout: 504,
  overloaded: 503,
  configuration: 503,
};

const NOT_FOUND = "That section could not be found.";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sectionId: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { ok: false as const, error: "You need to be signed in to do that." },
      { status: 401 },
    );
  }

  const { sectionId } = await params;
  const parsedId = sectionIdSchema.safeParse(sectionId);
  if (!parsedId.success) {
    return NextResponse.json({ ok: false as const, error: NOT_FOUND }, { status: 404 });
  }

  // Ownership before any work, and the same reply either way.
  const section = await findOwnedSection(parsedId.data, userId);
  if (!section) {
    return NextResponse.json({ ok: false as const, error: NOT_FOUND }, { status: 404 });
  }

  let instructions: string | null = null;
  try {
    const body = bodySchema.safeParse(await request.json());
    if (body.success) instructions = body.data.instructions ?? null;
  } catch {
    // An unreadable body just means no instructions.
  }

  try {
    const data = await generateChapterSection(section.id, userId, instructions);
    return NextResponse.json({ ok: true as const, data });
  } catch (error) {
    console.error(
      `[section-generate] ${
        error instanceof AiError
          ? error.code
          : error instanceof Error
            ? error.name
            : "UnknownError"
      }`,
    );
    const status = error instanceof AiError ? (STATUS_BY_CODE[error.code] ?? 500) : 500;
    return NextResponse.json(
      { ok: false as const, error: userMessageForAiError(error) },
      { status },
    );
  }
}
