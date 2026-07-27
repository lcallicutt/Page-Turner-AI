import "server-only";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "@/lib/db";
import { aiGenerations } from "@/db/schema";
import { AiError } from "./errors";
import { getAiProvider } from "./provider";
import type { GenerationKind, StructuredGenerationResult } from "./types";
import { releaseUsageSlot, reserveUsageSlot } from "./usage-service";

/**
 * The single gateway every AI generation goes through. Responsibilities:
 *
 * 1. record a pending ai_generations row — the partial unique index rejects
 *    a second in-flight generation of the same kind for the project
 * 2. reserve a monthly usage slot (atomic, guarded)
 * 3. call the configured provider
 * 4. finalize the audit row (tokens on success, our error code on failure)
 *    and release the usage slot when the provider failed
 *
 * Callers are trusted to have verified project ownership already — every
 * caller resolves the project via findOwnedProject before building a
 * prompt, because prompts are assembled from owned data.
 */

export interface RunGenerationParams<Schema extends z.ZodType> {
  userId: string;
  projectId: string;
  kind: GenerationKind;
  promptVersion: string;
  system: string;
  user: string;
  schema: Schema;
  maxTokens?: number;
}

export interface RunGenerationOutcome<T> extends StructuredGenerationResult<T> {
  generationId: string;
}

/**
 * Postgres unique_violation, thrown when a pending row already exists.
 * Drizzle wraps driver errors (DrizzleQueryError with a `cause`), so the
 * whole cause chain is inspected.
 */
function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    const code = (current as { code?: unknown }).code;
    const message = (current as { message?: unknown }).message;
    if (
      code === "23505" ||
      (typeof message === "string" && message.includes("ai_generations_pending_unique"))
    ) {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export async function runStructuredGeneration<Schema extends z.ZodType>(
  params: RunGenerationParams<Schema>,
): Promise<RunGenerationOutcome<z.infer<Schema>>> {
  const db = getDb();
  const provider = getAiProvider();

  // 1. Audit row first: doubles as the duplicate-submission lock.
  let generationId: string;
  try {
    const [row] = await db
      .insert(aiGenerations)
      .values({
        userId: params.userId,
        projectId: params.projectId,
        kind: params.kind,
        promptVersion: params.promptVersion,
        provider: provider.name,
        status: "pending",
      })
      .returning({ id: aiGenerations.id });
    generationId = row.id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AiError("duplicate-request", "A generation of this kind is already running");
    }
    throw error;
  }

  // 2. Usage slot. On failure, mark the audit row failed before rethrowing.
  let periodStart: string;
  try {
    ({ periodStart } = await reserveUsageSlot(params.userId));
  } catch (error) {
    await finalizeFailure(generationId, params.userId, error);
    throw error;
  }

  // 3–4. Provider call, then finalize either way.
  try {
    const result = await provider.generateStructured({
      kind: params.kind,
      promptVersion: params.promptVersion,
      system: params.system,
      user: params.user,
      schema: params.schema,
      maxTokens: params.maxTokens,
    });

    await db
      .update(aiGenerations)
      .set({
        status: "succeeded",
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        completedAt: new Date(),
      })
      .where(and(eq(aiGenerations.id, generationId), eq(aiGenerations.userId, params.userId)));

    return { ...result, generationId };
  } catch (error) {
    await releaseUsageSlot(params.userId, periodStart);
    await finalizeFailure(generationId, params.userId, error);
    throw error;
  }
}

/** Mark the audit row failed with our internal code — never a provider message. */
async function finalizeFailure(
  generationId: string,
  userId: string,
  error: unknown,
): Promise<void> {
  try {
    const db = getDb();
    await db
      .update(aiGenerations)
      .set({
        status: "failed",
        errorCode: error instanceof AiError ? error.code : "provider",
        completedAt: new Date(),
      })
      .where(and(eq(aiGenerations.id, generationId), eq(aiGenerations.userId, userId)));
  } catch (finalizeError) {
    console.error(
      `[ai-generation] Failed to finalize audit row: ${
        finalizeError instanceof Error ? finalizeError.name : "UnknownError"
      }`,
    );
  }
}
