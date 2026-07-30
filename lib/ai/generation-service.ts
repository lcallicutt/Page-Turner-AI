import "server-only";
import { and, eq, isNull, lt } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "@/lib/db";
import { aiGenerations } from "@/db/schema";
import { getAiEnv } from "@/lib/env";
import { AiError } from "./errors";
import { getAiProvider } from "./provider";
import type { GenerationKind, StructuredGenerationResult } from "./types";
import { currentPeriodStart, releaseUsageSlot, reserveUsageSlot } from "./usage-service";

/**
 * The single gateway every AI generation goes through. Responsibilities:
 *
 * 1. record a pending ai_generations row — the partial unique index rejects
 *    a second in-flight generation of the same kind for the project
 * 2. reserve a monthly usage slot (atomic, guarded)
 * 3. call the configured provider
 * 4. hand the output to the caller's `persist` step, which validates it and
 *    writes the rows the author actually asked for
 * 5. finalize the audit row (tokens on success, our error code on failure),
 *    releasing the usage slot whenever anything after the reservation failed
 *
 * Step 4 lives *inside* the gateway on purpose. A generation that produced
 * an unusable result (no chapters, a failed write) must not leave the audit
 * row reading "succeeded" while the author is charged a slot for output
 * they never received.
 *
 * Callers are trusted to have verified project ownership already — every
 * caller resolves the project via findOwnedProject before building a
 * prompt, because prompts are assembled from owned data.
 */

export interface RunGenerationParams<Schema extends z.ZodType, Persisted> {
  userId: string;
  projectId: string;
  kind: GenerationKind;
  /**
   * What within the project this generation targets — a chapter id, a
   * section id. Omitted for project-wide kinds. The duplicate-request lock
   * is keyed on it, so two different chapters can draft at once while the
   * same chapter twice cannot.
   */
  targetId?: string | null;
  promptVersion: string;
  system: string;
  user: string;
  schema: Schema;
  maxTokens?: number;
  /**
   * Validate the provider's output and persist it. Runs before the audit
   * row is marked succeeded, so throwing here releases the usage slot and
   * records the failure instead of charging for a discarded result.
   */
  persist: (output: z.infer<Schema>, generationId: string) => Promise<Persisted>;
}

export interface RunGenerationOutcome<T, Persisted> extends StructuredGenerationResult<T> {
  generationId: string;
  /** Whatever the `persist` step returned. */
  persisted: Persisted;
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

/**
 * Fail generations that were left `pending` by a process that died before
 * finalizing them.
 *
 * Without this, the partial unique index that suppresses duplicate requests
 * becomes a permanent lock: every later attempt at that kind for the
 * project answers 409 with no way for the author to recover. A row is only
 * considered abandoned once it is older than a full request timeout plus a
 * generous margin, so a genuinely in-flight generation is never reaped.
 * The usage slot it reserved is returned too — the period is derived from
 * when the row was created, so a reap in a later month credits the right
 * one.
 */
async function reapAbandonedGenerations(
  userId: string,
  projectId: string,
  kind: GenerationKind,
  targetId: string | null,
): Promise<void> {
  const staleAfterMs = getAiEnv().AI_REQUEST_TIMEOUT_MS + 60_000;
  const cutoff = new Date(Date.now() - staleAfterMs);

  try {
    const db = getDb();
    const reaped = await db
      .update(aiGenerations)
      .set({ status: "failed", errorCode: "timeout", completedAt: new Date() })
      .where(
        and(
          eq(aiGenerations.userId, userId),
          eq(aiGenerations.projectId, projectId),
          eq(aiGenerations.kind, kind),
          // Scoped to the same target the insert below will use. Reaping
          // by (project, kind) alone would let a request for one chapter
          // clear a genuinely in-flight generation for another.
          targetId === null
            ? isNull(aiGenerations.targetId)
            : eq(aiGenerations.targetId, targetId),
          eq(aiGenerations.status, "pending"),
          lt(aiGenerations.createdAt, cutoff),
        ),
      )
      .returning({ createdAt: aiGenerations.createdAt });

    for (const row of reaped) {
      await releaseUsageSlot(userId, currentPeriodStart(row.createdAt));
    }
  } catch (error) {
    // Best effort: a failed reap must not block a legitimate request.
    console.error(
      `[ai-generation] Reaping abandoned generations failed: ${
        error instanceof Error ? error.name : "UnknownError"
      }`,
    );
  }
}

export async function runStructuredGeneration<Schema extends z.ZodType, Persisted>(
  params: RunGenerationParams<Schema, Persisted>,
): Promise<RunGenerationOutcome<z.infer<Schema>, Persisted>> {
  const db = getDb();
  const provider = getAiProvider();

  // 0. Clear any generation abandoned by a crashed process, so a stuck
  //    lock cannot 409 this project forever.
  const targetId = params.targetId ?? null;
  await reapAbandonedGenerations(params.userId, params.projectId, params.kind, targetId);

  // 1. Audit row first: doubles as the duplicate-submission lock.
  let generationId: string;
  try {
    const [row] = await db
      .insert(aiGenerations)
      .values({
        userId: params.userId,
        projectId: params.projectId,
        kind: params.kind,
        targetId,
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

  // 3–5. Provider call, persistence, then finalize either way.
  //
  // Tracks whether the author's content actually landed. Once it has, a
  // later failure (the finalize UPDATE, say) must not refund the slot:
  // they keep the generated result, so refunding would hand out free
  // generations and leave usage history disagreeing with what was stored.
  let didPersist = false;
  try {
    const result = await provider.generateStructured({
      kind: params.kind,
      promptVersion: params.promptVersion,
      system: params.system,
      user: params.user,
      schema: params.schema,
      maxTokens: params.maxTokens,
    });

    // Validation and writes happen before the row is marked succeeded, so a
    // result the author cannot use is never billed as one they can.
    const persisted = await params.persist(result.output, generationId);
    didPersist = true;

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

    return { ...result, generationId, persisted };
  } catch (error) {
    if (!didPersist) {
      await releaseUsageSlot(params.userId, periodStart);
    }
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
