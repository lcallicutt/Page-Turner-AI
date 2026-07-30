import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AiError, userMessageForAiError } from "@/lib/ai/errors";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedChapter } from "@/lib/db/manuscript";
import type { ManuscriptChapter } from "@/db/schema";

/**
 * Shared plumbing for the chapter generation endpoints. Each handler:
 *   - authenticates via the server session (never an id from the client)
 *   - re-checks chapter ownership before doing any work
 *   - maps AiError codes to safe messages and sensible HTTP statuses
 *   - never forwards a provider error, stack trace, or database error out
 *
 * The chapter is resolved by its own id rather than by "chapter N of
 * project P", and the lookup carries the session's user id in its WHERE
 * clause. A caller naming someone else's chapter and one naming a chapter
 * that was never created get byte-identical 404s.
 */

const chapterIdSchema = z.uuid();

export type ChapterHandlerResult = { ok: true; data: unknown } | { ok: false; error: string };

const STATUS_BY_CODE: Partial<Record<AiError["code"], number>> = {
  "usage-limit": 429,
  "rate-limited": 429,
  "duplicate-request": 409,
  timeout: 504,
  overloaded: 503,
  configuration: 503,
};

const NOT_FOUND = "That chapter could not be found.";

export async function handleChapterGeneration(
  rawChapterId: string,
  run: (chapter: ManuscriptChapter, userId: string) => Promise<unknown>,
): Promise<NextResponse<ChapterHandlerResult>> {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { ok: false as const, error: "You need to be signed in to do that." },
      { status: 401 },
    );
  }

  const parsedId = chapterIdSchema.safeParse(rawChapterId);
  if (!parsedId.success) {
    return NextResponse.json({ ok: false as const, error: NOT_FOUND }, { status: 404 });
  }

  const chapter = await findOwnedChapter(parsedId.data, userId);
  if (!chapter) {
    return NextResponse.json({ ok: false as const, error: NOT_FOUND }, { status: 404 });
  }

  try {
    const data = await run(chapter, userId);
    return NextResponse.json({ ok: true as const, data });
  } catch (error) {
    // Only the code or error *name* — never the message, which could carry
    // manuscript text, a prompt, or a connection string.
    console.error(
      `[chapter-generate] ${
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

/** Parse a JSON body, treating anything unreadable as an empty object. */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
