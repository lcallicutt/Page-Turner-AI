import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";
import { z } from "zod";
import * as schema from "@/db/schema";
import { AiError } from "@/lib/ai/errors";
import { resetEnvCacheForTesting } from "@/lib/env";

const originalEnv = { ...process.env };

/**
 * The generation gateway orchestrates: audit row → usage slot → provider →
 * finalize. These tests script the database driver and swap the provider
 * and usage service for controllable fakes, then assert the exact
 * bookkeeping performed on each path. No network, no real API.
 */

type Executed = { sql: string; params: unknown[] };
const executed: Executed[] = [];
let rowQueue: unknown[][] = [];
let insertShouldFailUnique = false;
/** Simulates the connection dropping while recording success. */
let succeededUpdateShouldFail = false;

vi.mock("@/lib/db", () => ({
  getDb: () =>
    drizzle(
      async (sql, params) => {
        if (insertShouldFailUnique && sql.toLowerCase().startsWith("insert")) {
          const error = new Error(
            'duplicate key value violates unique constraint "ai_generations_pending_unique"',
          ) as Error & { code: string };
          error.code = "23505";
          throw error;
        }
        if (succeededUpdateShouldFail && params.includes("succeeded")) {
          throw new Error("connection terminated unexpectedly");
        }
        executed.push({ sql, params });
        // The proxy driver maps rows positionally (array per row).
        return { rows: rowQueue.shift() ?? [] };
      },
      { schema },
    ),
}));

const generateStructured = vi.fn();
vi.mock("@/lib/ai/provider", () => ({
  getAiProvider: () => ({ name: "mock", generateStructured }),
}));

const reserveUsageSlot = vi.fn();
const releaseUsageSlot = vi.fn();
vi.mock("@/lib/ai/usage-service", () => ({
  reserveUsageSlot: (...args: unknown[]) => reserveUsageSlot(...args),
  releaseUsageSlot: (...args: unknown[]) => releaseUsageSlot(...args),
  currentPeriodStart: (now: Date = new Date()) =>
    `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`,
}));

/**
 * The gateway reaps abandoned rows before inserting, so the first statement
 * is that cleanup UPDATE. Assertions about finalizing therefore look at the
 * update issued *after* the pending row was inserted.
 */
function finalizeQuery(): Executed | undefined {
  const insertIndex = executed.findIndex((q) => q.sql.toLowerCase().startsWith("insert"));
  return executed.slice(insertIndex + 1).find((q) => q.sql.toLowerCase().startsWith("update"));
}

const { runStructuredGeneration } = await import("@/lib/ai/generation-service");

const USER_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const GENERATION_ID = "33333333-3333-4333-8333-333333333333";

const persist = vi.fn();

const params = {
  userId: USER_ID,
  projectId: PROJECT_ID,
  kind: "positioning" as const,
  promptVersion: "positioning-v1",
  system: "system",
  user: "user",
  schema: z.object({ answer: z.string() }),
  persist: (output: { answer: string }, generationId: string) => persist(output, generationId),
};

beforeEach(() => {
  executed.length = 0;
  rowQueue = [];
  insertShouldFailUnique = false;
  succeededUpdateShouldFail = false;
  generateStructured.mockReset();
  reserveUsageSlot.mockReset();
  releaseUsageSlot.mockReset();
  persist.mockReset();
  persist.mockResolvedValue({ saved: true });
  reserveUsageSlot.mockResolvedValue({ periodStart: "2026-07-01" });
  // The reaper derives its staleness window from the AI request timeout.
  resetEnvCacheForTesting();
  process.env.AI_PROVIDER = "mock";
});

afterEach(() => {
  process.env = { ...originalEnv };
  resetEnvCacheForTesting();
});

describe("runStructuredGeneration", () => {
  it("records pending, calls the provider, then finalizes success with tokens", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 100,
      outputTokens: 200,
    });

    const result = await runStructuredGeneration(params);

    expect(result.output).toEqual({ answer: "ok" });
    expect(result.generationId).toBe(GENERATION_ID);

    const insert = executed.find((q) => q.sql.toLowerCase().startsWith("insert"))!;
    expect(insert.sql.toLowerCase()).toContain('insert into "ai_generations"');
    expect(insert.params).toContain(USER_ID);
    expect(insert.params).toContain(PROJECT_ID);

    const update = finalizeQuery();
    expect(update!.params).toContain("succeeded");
    expect(update!.params).toContain(100);
    expect(update!.params).toContain(200);
    // Finalize is scoped to the owner as well.
    expect(update!.params).toContain(USER_ID);

    expect(reserveUsageSlot).toHaveBeenCalledWith(USER_ID);
    expect(releaseUsageSlot).not.toHaveBeenCalled();
    expect(persist).toHaveBeenCalledWith({ answer: "ok" }, GENERATION_ID);
    expect(result.persisted).toEqual({ saved: true });
  });

  it("persists before marking the row succeeded", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 1,
      outputTokens: 1,
    });

    const order: string[] = [];
    persist.mockImplementation(async () => {
      // Only the pending insert has run by now — success is not yet recorded.
      order.push(
        executed.some((q) => q.params.includes("succeeded")) ? "succeeded" : "persist",
      );
      return {};
    });

    await runStructuredGeneration(params);
    expect(order).toEqual(["persist"]);
  });

  it("releases the slot and records failure when validation rejects the output", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 10,
      outputTokens: 20,
    });
    // What an empty outline / zero title options looks like to the gateway.
    persist.mockRejectedValue(new AiError("invalid-output", "no chapters"));

    await expect(runStructuredGeneration(params)).rejects.toMatchObject({
      code: "invalid-output",
    });

    // The author is not charged for a result they never received.
    expect(releaseUsageSlot).toHaveBeenCalledWith(USER_ID, "2026-07-01");
    const update = finalizeQuery();
    expect(update!.params).toContain("failed");
    expect(update!.params).toContain("invalid-output");
    expect(update!.params).not.toContain("succeeded");
  });

  it("releases the slot when persisting the result fails", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 10,
      outputTokens: 20,
    });
    persist.mockRejectedValue(new Error("insert failed"));

    await expect(runStructuredGeneration(params)).rejects.toThrow();

    expect(releaseUsageSlot).toHaveBeenCalledWith(USER_ID, "2026-07-01");
    const update = finalizeQuery();
    expect(update!.params).toContain("failed");
  });

  it("keeps the slot charged when content was persisted but finalizing fails", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 1,
      outputTokens: 1,
    });
    succeededUpdateShouldFail = true;

    await expect(runStructuredGeneration(params)).rejects.toThrow();

    // The content was written before the failure, so the author keeps it.
    // Refunding here would hand out a free generation and leave usage
    // history disagreeing with what is actually stored.
    expect(persist).toHaveBeenCalled();
    expect(releaseUsageSlot).not.toHaveBeenCalled();
  });

  it("reaps a generation abandoned by a crashed process and returns its slot", async () => {
    // First result set feeds the reaper's RETURNING; then the pending insert.
    rowQueue = [[["2026-06-15T10:00:00Z"]], [[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 1,
      outputTokens: 1,
    });

    await runStructuredGeneration(params);

    const reap = executed[0];
    expect(reap.sql.toLowerCase()).toContain('update "ai_generations"');
    // Only rows still pending and older than the staleness window.
    expect(reap.params).toContain("pending");
    expect(reap.params).toContain(PROJECT_ID);
    // The orphaned slot is credited back to the month it was taken in,
    // not to whichever month the reap happens to run in.
    expect(releaseUsageSlot).toHaveBeenCalledWith(USER_ID, "2026-06-01");
  });

  it("does not release anything when there is nothing abandoned to reap", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 1,
      outputTokens: 1,
    });

    await runStructuredGeneration(params);
    expect(releaseUsageSlot).not.toHaveBeenCalled();
  });

  it("maps the duplicate-pending unique violation to duplicate-request", async () => {
    insertShouldFailUnique = true;
    await expect(runStructuredGeneration(params)).rejects.toMatchObject({
      code: "duplicate-request",
    });
    // Nothing was reserved for a request that never started.
    expect(reserveUsageSlot).not.toHaveBeenCalled();
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("marks the audit row failed when the usage limit blocks the request", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    reserveUsageSlot.mockRejectedValue(new AiError("usage-limit", "limit"));

    await expect(runStructuredGeneration(params)).rejects.toMatchObject({
      code: "usage-limit",
    });

    expect(generateStructured).not.toHaveBeenCalled();
    const update = finalizeQuery();
    expect(update!.params).toContain("failed");
    expect(update!.params).toContain("usage-limit");
  });

  it("releases the usage slot and records our error code when the provider fails", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockRejectedValue(
      new AiError("rate-limited", "raw provider message with details"),
    );

    await expect(runStructuredGeneration(params)).rejects.toMatchObject({
      code: "rate-limited",
    });

    expect(releaseUsageSlot).toHaveBeenCalledWith(USER_ID, "2026-07-01");
    const update = finalizeQuery();
    expect(update!.params).toContain("failed");
    expect(update!.params).toContain("rate-limited");
    // The raw provider message is never persisted.
    expect(update!.params).not.toContain("raw provider message with details");
  });

  it("stores a generic code for unexpected non-AiError failures", async () => {
    rowQueue = [[], [[GENERATION_ID]], []];
    generateStructured.mockRejectedValue(new Error("socket hang up"));

    await expect(runStructuredGeneration(params)).rejects.toThrow();
    const update = finalizeQuery();
    expect(update!.params).toContain("provider");
    expect(update!.params).not.toContain("socket hang up");
  });
});
