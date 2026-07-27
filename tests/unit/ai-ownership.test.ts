import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";
import * as schema from "@/db/schema";

/**
 * Ownership enforcement for the Phase 3 AI tables, using the same proxy
 * driver technique as ownership.test.ts: run the real query builders and
 * assert the generated SQL scopes every read to the owner.
 */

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

const {
  findAcceptedPositioning,
  findCurrentOutline,
  findOutlineVersion,
  listOutlineVersions,
  listPositioningRecommendations,
  listProjectGenerations,
  listTitleOptions,
  listUserGenerations,
} = await import("@/lib/db/ai");

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  executed.length = 0;
  rowQueue = [];
});

describe("AI table reads are always owner-scoped", () => {
  const cases: [string, () => Promise<unknown>][] = [
    [
      "listPositioningRecommendations",
      () => listPositioningRecommendations(PROJECT_ID, USER_ID),
    ],
    ["findAcceptedPositioning", () => findAcceptedPositioning(PROJECT_ID, USER_ID)],
    ["listTitleOptions", () => listTitleOptions(PROJECT_ID, USER_ID)],
    ["findCurrentOutline", () => findCurrentOutline(PROJECT_ID, USER_ID)],
    ["findOutlineVersion", () => findOutlineVersion(PROJECT_ID, USER_ID, 1)],
    ["listOutlineVersions", () => listOutlineVersions(PROJECT_ID, USER_ID)],
    ["listProjectGenerations", () => listProjectGenerations(PROJECT_ID, USER_ID)],
    ["listUserGenerations", () => listUserGenerations(USER_ID)],
  ];

  for (const [name, run] of cases) {
    it(`${name} carries user_id in every query it issues`, async () => {
      await run();
      expect(executed.length).toBeGreaterThan(0);
      for (const query of executed) {
        expect(query.sql).toContain("user_id");
        expect(query.params).toContain(USER_ID);
        expect(query.sql.toLowerCase()).toMatch(/where[\s\S]*user_id/);
      }
    });
  }

  it("findCurrentOutline stops after the outline miss and never reads chapters", async () => {
    const result = await findCurrentOutline(PROJECT_ID, USER_ID);
    expect(result).toBeNull();
    expect(executed).toHaveLength(1);
  });

  it("findCurrentOutline scopes the chapter read to the owner too", async () => {
    // Positional row matching the outlines table's column order.
    rowQueue = [
      [
        [
          "33333333-3333-4333-8333-333333333333",
          PROJECT_ID,
          USER_ID,
          1,
          "generated",
          null,
          null,
          true,
          null,
          null,
          null,
          null,
          "2026-07-01T00:00:00Z",
          "2026-07-01T00:00:00Z",
        ],
      ],
    ];
    await findCurrentOutline(PROJECT_ID, USER_ID);
    expect(executed).toHaveLength(2);
    expect(executed[1].sql).toContain("user_id");
    expect(executed[1].params).toContain(USER_ID);
  });
});
