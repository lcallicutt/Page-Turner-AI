import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";
import { z } from "zod";
import * as schema from "@/db/schema";
import { AiError } from "@/lib/ai/errors";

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
}));

const { runStructuredGeneration } = await import("@/lib/ai/generation-service");

const USER_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const GENERATION_ID = "33333333-3333-4333-8333-333333333333";

const params = {
  userId: USER_ID,
  projectId: PROJECT_ID,
  kind: "positioning" as const,
  promptVersion: "positioning-v1",
  system: "system",
  user: "user",
  schema: z.object({ answer: z.string() }),
};

beforeEach(() => {
  executed.length = 0;
  rowQueue = [];
  insertShouldFailUnique = false;
  generateStructured.mockReset();
  reserveUsageSlot.mockReset();
  releaseUsageSlot.mockReset();
  reserveUsageSlot.mockResolvedValue({ periodStart: "2026-07-01" });
});

describe("runStructuredGeneration", () => {
  it("records pending, calls the provider, then finalizes success with tokens", async () => {
    rowQueue = [[[GENERATION_ID]], []];
    generateStructured.mockResolvedValue({
      output: { answer: "ok" },
      model: "mock",
      inputTokens: 100,
      outputTokens: 200,
    });

    const result = await runStructuredGeneration(params);

    expect(result.output).toEqual({ answer: "ok" });
    expect(result.generationId).toBe(GENERATION_ID);

    const insert = executed[0];
    expect(insert.sql.toLowerCase()).toContain('insert into "ai_generations"');
    expect(insert.params).toContain(USER_ID);
    expect(insert.params).toContain(PROJECT_ID);

    const update = executed.find((q) => q.sql.toLowerCase().startsWith("update"));
    expect(update!.params).toContain("succeeded");
    expect(update!.params).toContain(100);
    expect(update!.params).toContain(200);
    // Finalize is scoped to the owner as well.
    expect(update!.params).toContain(USER_ID);

    expect(reserveUsageSlot).toHaveBeenCalledWith(USER_ID);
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
    rowQueue = [[[GENERATION_ID]], []];
    reserveUsageSlot.mockRejectedValue(new AiError("usage-limit", "limit"));

    await expect(runStructuredGeneration(params)).rejects.toMatchObject({
      code: "usage-limit",
    });

    expect(generateStructured).not.toHaveBeenCalled();
    const update = executed.find((q) => q.sql.toLowerCase().startsWith("update"));
    expect(update!.params).toContain("failed");
    expect(update!.params).toContain("usage-limit");
  });

  it("releases the usage slot and records our error code when the provider fails", async () => {
    rowQueue = [[[GENERATION_ID]], []];
    generateStructured.mockRejectedValue(
      new AiError("rate-limited", "raw provider message with details"),
    );

    await expect(runStructuredGeneration(params)).rejects.toMatchObject({
      code: "rate-limited",
    });

    expect(releaseUsageSlot).toHaveBeenCalledWith(USER_ID, "2026-07-01");
    const update = executed.find((q) => q.sql.toLowerCase().startsWith("update"));
    expect(update!.params).toContain("failed");
    expect(update!.params).toContain("rate-limited");
    // The raw provider message is never persisted.
    expect(update!.params).not.toContain("raw provider message with details");
  });

  it("stores a generic code for unexpected non-AiError failures", async () => {
    rowQueue = [[[GENERATION_ID]], []];
    generateStructured.mockRejectedValue(new Error("socket hang up"));

    await expect(runStructuredGeneration(params)).rejects.toThrow();
    const update = executed.find((q) => q.sql.toLowerCase().startsWith("update"));
    expect(update!.params).toContain("provider");
    expect(update!.params).not.toContain("socket hang up");
  });
});
