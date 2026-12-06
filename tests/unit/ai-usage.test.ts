import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";
import * as schema from "@/db/schema";
import { resetEnvCacheForTesting } from "@/lib/env";

type Executed = { sql: string; params: unknown[] };
const executed: Executed[] = [];
let rowQueue: unknown[][] = [];

vi.mock("@/lib/db", () => ({
  getDb: () =>
    drizzle(
      async (sql, params) => {
        executed.push({ sql, params });
        return { rows: rowQueue.shift() ?? [] };
      },
      { schema },
    ),
}));

const { currentPeriodStart, getUsageSummary, releaseUsageSlot, reserveUsageSlot } =
  await import("@/lib/ai/usage-service");

const USER_ID = "22222222-2222-4222-8222-222222222222";
const originalEnv = { ...process.env };

beforeEach(() => {
  executed.length = 0;
  rowQueue = [];
  resetEnvCacheForTesting();
  process.env.AI_PROVIDER = "mock";
  process.env.AI_MONTHLY_DEFAULT_LIMIT = "50";
});

afterEach(() => {
  process.env = { ...originalEnv };
  resetEnvCacheForTesting();
});

describe("currentPeriodStart", () => {
  it("returns the first day of the current UTC month", () => {
    expect(currentPeriodStart(new Date("2026-07-27T23:59:59Z"))).toBe("2026-07-01");
    expect(currentPeriodStart(new Date("2026-01-01T00:00:00Z"))).toBe("2026-01-01");
  });

  it("uses UTC, not local time", () => {
    // 2026-08-01T00:30Z is still July in UTC-negative zones; UTC must win.
    expect(currentPeriodStart(new Date("2026-08-01T00:30:00Z"))).toBe("2026-08-01");
  });
});

describe("reserveUsageSlot", () => {
  it("guards the increment with the limit inside a single UPDATE", async () => {
    // Queries: user_access limit lookup, users clerk-id lookup (empty →
    // no entitlement/ledger queries), insert-if-missing, guarded update.
    rowQueue = [[[0]], [], [], [[1]]];
    await reserveUsageSlot(USER_ID);

    const update = executed.find((q) => q.sql.toLowerCase().startsWith("update"));
    expect(update).toBeDefined();
    // The check and the increment are one atomic statement.
    expect(update!.sql).toContain('"request_count" + 1');
    expect(update!.sql).toContain('"request_count" <');
    expect(update!.params).toContain(USER_ID);
    // Default limit from env applies when the per-user override is 0.
    expect(update!.params).toContain(50);
  });

  it("throws the usage-limit error when no row was updated", async () => {
    rowQueue = [[[0]], [], [], []];
    await expect(reserveUsageSlot(USER_ID)).rejects.toMatchObject({
      code: "usage-limit",
    });
  });

  it("prefers a per-user limit override when set", async () => {
    rowQueue = [[[200]], [], [], [[1]]];
    await reserveUsageSlot(USER_ID);
    const update = executed.find((q) => q.sql.toLowerCase().startsWith("update"));
    expect(update!.params).toContain(200);
    expect(update!.params).not.toContain(50);
  });
});

describe("releaseUsageSlot", () => {
  it("decrements with a floor of zero and never throws", async () => {
    await releaseUsageSlot(USER_ID, "2026-07-01");
    const update = executed.find((q) => q.sql.toLowerCase().startsWith("update"));
    expect(update!.sql.toLowerCase()).toContain("greatest");
    expect(update!.params).toContain(USER_ID);
  });
});

describe("getUsageSummary", () => {
  it("computes remaining from the stored count", async () => {
    rowQueue = [[[0]], [], [[12]]];
    const summary = await getUsageSummary(USER_ID);
    expect(summary).toMatchObject({ limit: 50, used: 12, remaining: 38 });
  });

  it("treats a missing period row as zero usage", async () => {
    rowQueue = [[[0]], [], []];
    const summary = await getUsageSummary(USER_ID);
    expect(summary.used).toBe(0);
    expect(summary.remaining).toBe(50);
  });

  it("floors remaining at zero if the limit was lowered mid-month", async () => {
    rowQueue = [[[10]], [], [[30]]];
    const summary = await getUsageSummary(USER_ID);
    expect(summary.remaining).toBe(0);
  });
});
