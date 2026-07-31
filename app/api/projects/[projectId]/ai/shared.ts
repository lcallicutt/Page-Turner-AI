import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AiError, userMessageForAiError } from "@/lib/ai/errors";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";

/**
 * Shared plumbing for the AI generation endpoints. Each handler:
 *   - authenticates via the server session (no ids from the client)
 *   - re-checks project ownership before any work
 *   - maps AiError codes to safe messages and sensible HTTP statuses
 *   - never forwards provider errors to the browser
 */

const projectIdSchema = z.uuid();

export type GenerationHandlerResult =
  { ok: true; data: unknown } | { ok: false; error: string };

const STATUS_BY_CODE: Partial<Record<AiError["code"], number>> = {
  "usage-limit": 429,
  "rate-limited": 429,
  "duplicate-request": 409,
  timeout: 504,
  overloaded: 503,
  configuration: 503,
};

/**
 * A safe failure response, for handlers whose outcomes are richer than
 * "generated or threw" — a review that found nothing written, say. Keeps
 * every AI route answering in one shape rather than inventing its own.
 */
export function generationFailure(
  message: string,
  status: number,
): NextResponse<GenerationHandlerResult> {
  return NextResponse.json({ ok: false as const, error: message }, { status });
}

export async function handleGeneration(
  rawProjectId: string,
  run: (projectId: string, userId: string) => Promise<unknown>,
): Promise<NextResponse<GenerationHandlerResult>> {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { ok: false as const, error: "You need to be signed in to do that." },
      { status: 401 },
    );
  }

  const parsedId = projectIdSchema.safeParse(rawProjectId);
  if (!parsedId.success) {
    return NextResponse.json(
      { ok: false as const, error: "That project could not be found." },
      { status: 404 },
    );
  }
  const projectId = parsedId.data;

  const project = await findOwnedProject(projectId, userId);
  if (!project) {
    // Someone else's project and a missing project answer identically.
    return NextResponse.json(
      { ok: false as const, error: "That project could not be found." },
      { status: 404 },
    );
  }

  try {
    const data = await run(projectId, userId);
    return NextResponse.json({ ok: true as const, data });
  } catch (error) {
    // Only the error *name/code* is logged — no message, no book content.
    console.error(
      `[ai-generate] ${error instanceof AiError ? error.code : error instanceof Error ? error.name : "UnknownError"}`,
    );
    const status = error instanceof AiError ? (STATUS_BY_CODE[error.code] ?? 500) : 500;
    return NextResponse.json(
      { ok: false as const, error: userMessageForAiError(error) },
      { status },
    );
  }
}
