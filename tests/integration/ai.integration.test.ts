import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { outlineOutputSchema } from "@/lib/ai/schemas/outline";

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

/**
 * Runs while the "model" is generating, so a test can land a concurrent
 * write in exactly the window a real generation leaves open.
 */
let duringGeneration: (() => Promise<void>) | null = null;

vi.mock("@/lib/ai/provider", async () => {
  const { createMockProvider } = await import("@/lib/ai/providers/mock");
  const inner = createMockProvider();
  return {
    getAiProvider: () => ({
      name: "mock" as const,
      generateStructured: async (request: Parameters<typeof inner.generateStructured>[0]) => {
        const result = await inner.generateStructured(request);
        if (duringGeneration) await duringGeneration();
        return result;
      },
    }),
  };
});

const { findCurrentOutline, listProjectGenerations } = await import("@/lib/db/ai");
const {
  acceptPositioning,
  createOutlineVersion,
  regenerateOutlineChapter,
  replaceOutlineContent,
  restoreOutlineVersion,
  saveOutlineDraft,
} = await import("@/lib/ai/features");
const { runStructuredGeneration } = await import("@/lib/ai/generation-service");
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

  it("accepts exactly one positioning recommendation under concurrency", async () => {
    if (!db) return;
    const [a, b, c] = await db
      .insert(schema.positioningRecommendations)
      .values(
        ["A", "B", "C"].map((label) => ({
          projectId,
          userId: ownerId,
          content: {
            positioningStatement: label,
            refinedAngle: label,
            marketGap: label,
            audienceInsight: label,
            uniqueSellingPoints: [label],
            suggestedPromise: label,
            risksToAvoid: [label],
          },
        })),
      )
      .returning({ id: schema.positioningRecommendations.id });

    // Three accepts racing: the single-statement CASE update means the last
    // writer wins outright rather than leaving several rows accepted.
    await Promise.all([
      acceptPositioning(projectId, ownerId, a.id),
      acceptPositioning(projectId, ownerId, b.id),
      acceptPositioning(projectId, ownerId, c.id),
    ]);

    const accepted = await db
      .select({ id: schema.positioningRecommendations.id })
      .from(schema.positioningRecommendations)
      .where(
        and(
          eq(schema.positioningRecommendations.projectId, projectId),
          isNotNull(schema.positioningRecommendations.acceptedAt),
        ),
      );
    expect(accepted).toHaveLength(1);
  });

  it("refuses to rewrite a version history points at, without emptying it", async () => {
    if (!db) return;
    // A generated version is a restore point; only an "edited" working copy
    // may ever be rewritten in place.
    const generated = await createOutlineVersion(projectId, ownerId, {
      source: "generated",
      introductionSummary: "Original intro",
      introductionHook: null,
      conclusionSummary: null,
      conclusionCallToAction: null,
      chapters: [
        {
          title: "Original chapter",
          summary: null,
          keyPoints: null,
          readerOutcome: null,
          estimatedWordCount: null,
          sections: null,
        },
      ],
    });

    await expect(
      replaceOutlineContent(generated.outlineId, projectId, ownerId, {
        introductionSummary: "Overwritten",
        introductionHook: null,
        conclusionSummary: null,
        conclusionCallToAction: null,
        chapters: [
          {
            title: "Overwritten chapter",
            summary: null,
            keyPoints: null,
            readerOutcome: null,
            estimatedWordCount: null,
            sections: null,
          },
        ],
      }),
    ).rejects.toThrow();

    const [row] = await db
      .select({ introductionSummary: schema.outlines.introductionSummary })
      .from(schema.outlines)
      .where(eq(schema.outlines.id, generated.outlineId));
    expect(row.introductionSummary).toBe("Original intro");

    // The refusal must not have deleted the chapters on its way out —
    // that would empty the very version the guard protects.
    const chapters = await db
      .select({ title: schema.outlineChapters.title })
      .from(schema.outlineChapters)
      .where(eq(schema.outlineChapters.outlineId, generated.outlineId));
    expect(chapters).toHaveLength(1);
    expect(chapters[0].title).toBe("Original chapter");
  });

  it("reaps an abandoned pending generation instead of blocking forever", async () => {
    if (!db) return;
    // Give this user room; an earlier test deliberately exhausts the limit.
    await db
      .update(schema.userAccess)
      .set({ aiMonthlyLimit: 100 })
      .where(eq(schema.userAccess.userId, ownerId));

    // A generation whose process died: pending, and far older than the
    // staleness window. Without reaping, its partial unique index entry
    // would 409 every future outline generation for this project.
    const abandoned = await db
      .insert(schema.aiGenerations)
      .values({
        userId: ownerId,
        projectId,
        kind: "outline",
        promptVersion: "outline-v1",
        status: "pending",
        createdAt: new Date(Date.now() - 60 * 60 * 1000),
      })
      .returning({ id: schema.aiGenerations.id });

    await expect(
      runStructuredGeneration({
        userId: ownerId,
        projectId,
        kind: "outline",
        promptVersion: "outline-v1",
        system: "system",
        user: "user",
        schema: outlineOutputSchema,
        persist: async () => ({ ok: true }),
      }),
    ).resolves.toMatchObject({ persisted: { ok: true } });

    const [reaped] = await db
      .select({ status: schema.aiGenerations.status })
      .from(schema.aiGenerations)
      .where(eq(schema.aiGenerations.id, abandoned[0].id));
    expect(reaped.status).toBe("failed");
  });

  it("keeps saving across the version the first edit mints", async () => {
    if (!db) return;
    const chapter = (title: string) => ({
      title,
      summary: null,
      keyPoints: null,
      readerOutcome: null,
      estimatedWordCount: null,
      sections: null,
    });
    const content = (title: string) => ({
      introductionSummary: "Intro",
      introductionHook: null,
      conclusionSummary: null,
      conclusionCallToAction: null,
      chapters: [chapter(title)],
    });

    // The editor opens on a *generated* outline, as it does right after
    // "generate outline".
    const generated = await createOutlineVersion(projectId, ownerId, {
      source: "generated",
      ...content("Generated chapter"),
    });

    // The first edit snapshots a working copy, so the current id changes.
    const first = await saveOutlineDraft(
      projectId,
      ownerId,
      generated.outlineId,
      content("First edit"),
    );
    expect(first.kind).toBe("saved");
    const workingCopyId = first.kind === "saved" ? first.outlineId : "";
    expect(workingCopyId).not.toBe(generated.outlineId);

    // The editor follows the id it was handed back. Before that was
    // returned, every later save was rejected as stale and the author's
    // continued typing was silently dropped.
    const second = await saveOutlineDraft(
      projectId,
      ownerId,
      workingCopyId,
      content("Second edit"),
    );
    expect(second.kind).toBe("saved");

    const after = await findCurrentOutline(projectId, ownerId);
    expect(after!.chapters[0].title).toBe("Second edit");
    // Edits collapse into the one working copy rather than one version each.
    expect(after!.outline.id).toBe(workingCopyId);

    // A save still addressing the superseded version is genuinely stale.
    const superseded = await saveOutlineDraft(
      projectId,
      ownerId,
      generated.outlineId,
      content("From a replaced editor"),
    );
    expect(superseded.kind).toBe("stale");
    const stillThere = await findCurrentOutline(projectId, ownerId);
    expect(stillThere!.chapters[0].title).toBe("Second edit");
  });

  it("regenerates a chapter against the outline as it is when the model returns", async () => {
    if (!db) return;
    await db
      .update(schema.userAccess)
      .set({ aiMonthlyLimit: 100 })
      .where(eq(schema.userAccess.userId, ownerId));

    const chapter = (title: string) => ({
      title,
      summary: null,
      keyPoints: null,
      readerOutcome: null,
      estimatedWordCount: null,
      sections: null,
    });

    // The state the caller sees before generation starts.
    await createOutlineVersion(projectId, ownerId, {
      source: "edited",
      introductionSummary: "Intro",
      introductionHook: null,
      conclusionSummary: null,
      conclusionCallToAction: null,
      chapters: [chapter("One"), chapter("Two"), chapter("Three")],
    });

    // The author edits a *different* chapter while the model is still
    // working. Regeneration must build on that, not on the copy it read
    // before the call — otherwise the edit is silently reverted.
    duringGeneration = async () => {
      const inFlight = await findCurrentOutline(projectId, ownerId);
      await replaceOutlineContent(inFlight!.outline.id, projectId, ownerId, {
        introductionSummary: "Intro",
        introductionHook: null,
        conclusionSummary: null,
        conclusionCallToAction: null,
        chapters: [chapter("One"), chapter("Two"), chapter("Three, edited mid-flight")],
      });
    };

    try {
      await regenerateOutlineChapter(projectId, ownerId, 0, null);
    } finally {
      duringGeneration = null;
    }

    const after = await findCurrentOutline(projectId, ownerId);
    expect(after!.chapters).toHaveLength(3);
    // Chapter 1 is the regenerated one...
    expect(after!.chapters[0].title).toContain("[Mock]");
    // ...and the concurrent edit to chapter 3 survived.
    expect(after!.chapters[2].title).toBe("Three, edited mid-flight");
  });

  it("restores a version and clears approval as one unit", async () => {
    if (!db) return;
    const current = await findCurrentOutline(projectId, ownerId);
    const restoreTo = current!.outline.version - 1;

    await db
      .update(schema.projects)
      .set({ outlineStatus: "approved", outlineApprovedAt: new Date() })
      .where(eq(schema.projects.id, projectId));

    await restoreOutlineVersion(projectId, ownerId, restoreTo);

    const [project] = await db
      .select({
        outlineStatus: schema.projects.outlineStatus,
        outlineApprovedAt: schema.projects.outlineApprovedAt,
      })
      .from(schema.projects)
      .where(eq(schema.projects.id, projectId));

    // Content and approval state moved together: an approved project whose
    // current outline is a restored draft would misrepresent what was approved.
    expect(project.outlineStatus).toBe("draft");
    expect(project.outlineApprovedAt).toBeNull();

    const restored = await findCurrentOutline(projectId, ownerId);
    expect(restored!.outline.source).toBe("restored");
    expect(restored!.outline.restoredFromVersion).toBe(restoreTo);
  });

  it("hides every AI row from another user", async () => {
    if (!db) return;
    expect(await findCurrentOutline(projectId, intruderId)).toBeNull();
    expect(await listProjectGenerations(projectId, intruderId)).toHaveLength(0);
  });
});
