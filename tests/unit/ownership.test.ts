import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";
import * as schema from "@/db/schema";

/**
 * Ownership enforcement is the most security-critical behaviour in Phase 2.
 *
 * These tests run the real query builders through Drizzle's proxy driver,
 * which hands us the actual generated SQL and parameters. A regression that
 * drops a `user_id` predicate therefore fails here rather than in production.
 */

type Executed = { sql: string; params: unknown[] };
const executed: Executed[] = [];

/**
 * Rows the fake driver returns, one entry per query in order. Anything not
 * queued resolves to an empty result, which is what an ownership miss looks
 * like to the real driver.
 */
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

const { findOwnedProject, findOwnedProjectWithPlan, listOwnedProjects } =
  await import("@/lib/db/projects");

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_USER_ID = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  executed.length = 0;
  rowQueue = [];
});

describe("findOwnedProject", () => {
  it("filters by project id AND owner in a single query", async () => {
    await findOwnedProject(PROJECT_ID, USER_ID);

    expect(executed).toHaveLength(1);
    const [query] = executed;
    expect(query.sql).toContain('"projects"');
    expect(query.sql).toContain("user_id");
    // Ownership is part of the WHERE clause, not a check performed after the
    // row has already been fetched.
    expect(query.sql.toLowerCase()).toMatch(/where[\s\S]*user_id/);
    expect(query.params).toContain(PROJECT_ID);
    expect(query.params).toContain(USER_ID);
  });

  it("returns null when the project belongs to someone else", async () => {
    // The driver returns no rows because the owner predicate excluded it.
    const result = await findOwnedProject(PROJECT_ID, OTHER_USER_ID);

    expect(result).toBeNull();
    expect(executed[0].params).toContain(OTHER_USER_ID);
  });

  it("returns the row when the caller owns it", async () => {
    rowQueue = [[{ id: PROJECT_ID, user_id: USER_ID, title: "Mine" }]];
    const result = await findOwnedProject(PROJECT_ID, USER_ID);
    expect(result).not.toBeNull();
  });
});

describe("findOwnedProjectWithPlan", () => {
  it("stops at the ownership check and never queries another user's plan", async () => {
    const result = await findOwnedProjectWithPlan(PROJECT_ID, OTHER_USER_ID);

    expect(result).toBeNull();
    // Exactly one query ran: the ownership lookup. No plan or chapter reads.
    expect(executed).toHaveLength(1);
  });

  it("scopes the plan and chapter queries to the owner as well", async () => {
    // Only the ownership query returns a row; the plan and chapter reads
    // come back empty, which is enough to inspect their SQL.
    rowQueue = [[{ id: PROJECT_ID, user_id: USER_ID, title: "Mine" }]];
    await findOwnedProjectWithPlan(PROJECT_ID, USER_ID);

    expect(executed.length).toBeGreaterThanOrEqual(3);
    // Every query in the sequence carries the owner id — belt and braces
    // even though the parent was already authorized.
    for (const query of executed) {
      expect(query.params).toContain(USER_ID);
      expect(query.sql).toContain("user_id");
    }
  });
});

describe("listOwnedProjects", () => {
  it("always scopes the list to the caller", async () => {
    await listOwnedProjects(USER_ID);

    expect(executed).toHaveLength(1);
    expect(executed[0].sql).toContain("user_id");
    expect(executed[0].params).toContain(USER_ID);
  });

  it("hides archived projects by default", async () => {
    await listOwnedProjects(USER_ID);
    expect(executed[0].sql).toContain("archived_at");
  });

  it("includes archived projects only when explicitly asked", async () => {
    await listOwnedProjects(USER_ID, { includeArchived: true });
    expect(executed[0].sql).toContain("user_id");
    expect(executed[0].sql).not.toContain("archived_at is null");
  });

  it("does not select planning prose for a list view", async () => {
    await listOwnedProjects(USER_ID);
    // Card rendering needs no long-form content; keeping it out of the
    // query avoids shipping manuscript text to a list page.
    expect(executed[0].sql).not.toContain("internal_description");
  });

  it("applies each supported sort without error", async () => {
    for (const sort of ["recent", "oldest", "title", "progress"] as const) {
      executed.length = 0;
      await listOwnedProjects(USER_ID, { sort });
      expect(executed[0].sql).toMatch(/order by/i);
    }
  });
});
