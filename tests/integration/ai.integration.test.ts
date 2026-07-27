import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Phase 3 integration tests against a real PostgreSQL database: the
 * duplicate-pending index, atomic usage accounting, outline versioning, and
 * ownership isolation on the AI tables are all verified by the database
 * itself. Skipped unless TEST_DATABASE_URL points at a disposable database
 * with the migrations applied. See docs/testing.md.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({
  getDb: () => db,
}));

const { findCurrentOutline, listProjectGenerations } = await import("@/lib/db/ai");
const { createOutlineVersion } = await import("@/lib/ai/features");
const { reserveUsageSlot, releaseUsageSlot, getUsageSummary } =
  await import("@/lib/ai/usage-service");

describeIfDb("Phase 3 AI tables against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;

  beforeAll(async () => {
    if (!db) return;
    process.env.AI_PROVIDER = "mock";
    process.env.AI_MONTHLY_DEFAULT_LIMIT ??= "50";

    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `ai_owner_${suffix}`, email: "ai-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `ai_intruder_${suffix}`, email: "ai-intruder@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "AI Test Book" })
      .returning({ id: schema.projects.id });
    projectId = project.id;
  });

  afterAll(async () => {
    if (db && ownerId) {
      await db.delete(schema.users).where(inArray(schema.users.id, [ownerId, intruderId]));
    }
    await pool?.end();
  });

  it("rejects a second in-flight generation of the same kind", async () => {
    if (!db) return;
    await db.insert(schema.aiGenerations).values({
      userId: ownerId,
      projectId,
      kind: "positioning",
      promptVersion: "positioning-v1",
      status: "pending",
    });

    await expect(
      db.insert(schema.aiGenerations).values({
        userId: ownerId,
        projectId,
        kind: "positioning",
        promptVersion: "positioning-v1",
        status: "pending",
      }),
    ).rejects.toThrow();

    // A different kind may run concurrently, and finishing frees the slot.
    await db.insert(schema.aiGenerations).values({
      userId: ownerId,
      projectId,
      kind: "titles",
      promptVersion: "titles-v1",
      status: "pending",
    });
    await db
      .update(schema.aiGenerations)
      .set({ status: "succeeded", completedAt: new Date() })
      .where(eq(schema.aiGenerations.projectId, projectId));

    await db.insert(schema.aiGenerations).values({
      userId: ownerId,
      projectId,
      kind: "positioning",
      promptVersion: "positioning-v1",
      status: "succeeded",
      completedAt: new Date(),
    });
  });

  it("enforces the monthly limit atomically under concurrency", async () => {
    if (!db) return;
    // Give the owner a tiny limit and race more requests than it allows.
    await db
      .insert(schema.userAccess)
      .values({ userId: ownerId, aiMonthlyLimit: 3 })
      .onConflictDoNothing();

    const attempts = await Promise.allSettled(
      Array.from({ length: 8 }, () => reserveUsageSlot(ownerId)),
    );
    const granted = attempts.filter((a) => a.status === "fulfilled").length;
    expect(granted).toBe(3);

    const summary = await getUsageSummary(ownerId);
    expect(summary.used).toBe(3);
    expect(summary.remaining).toBe(0);

    // Releasing one slot (failed generation) makes room for exactly one more.
    await releaseUsageSlot(ownerId, summary.periodStart);
    await expect(reserveUsageSlot(ownerId)).resolves.toBeTruthy();
    await expect(reserveUsageSlot(ownerId)).rejects.toMatchObject({ code: "usage-limit" });
  });

  it("versions outlines append-only and moves the current flag", async () => {
    if (!db) return;
    const draft = (title: string) => ({
      source: "generated" as const,
      introductionSummary: "Intro",
      introductionHook: "Hook",
      conclusionSummary: "Outro",
      conclusionCallToAction: "Act",
      chapters: [
        {
          title,
          summary: "Summary",
          keyPoints: ["A", "B"],
          readerOutcome: "Outcome",
          estimatedWordCount: 2000,
          sections: [{ title: "S1", summary: "Sec" }],
        },
      ],
    });

    const v1 = await createOutlineVersion(projectId, ownerId, draft("V1 Chapter"));
    const v2 = await createOutlineVersion(projectId, ownerId, draft("V2 Chapter"));
    expect(v1.version).toBe(1);
    expect(v2.version).toBe(2);

    const current = await findCurrentOutline(projectId, ownerId);
    expect(current?.outline.version).toBe(2);
    expect(current?.chapters[0].title).toBe("V2 Chapter");
    expect(current?.chapters[0].sections).toEqual([{ title: "S1", summary: "Sec" }]);

    // v1 still exists untouched.
    const [old] = await db
      .select()
      .from(schema.outlines)
      .where(and(eq(schema.outlines.projectId, projectId), eq(schema.outlines.version, 1)));
    expect(old.isCurrent).toBe(false);
  });

  it("hides every AI row from another user", async () => {
    if (!db) return;
    expect(await findCurrentOutline(projectId, intruderId)).toBeNull();
    expect(await listProjectGenerations(projectId, intruderId)).toHaveLength(0);
  });
});
