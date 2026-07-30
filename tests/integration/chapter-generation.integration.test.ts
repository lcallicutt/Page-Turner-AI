import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Phase 4 generation flows against a real PostgreSQL database.
 *
 * What is proved here, rather than reasoned about:
 *
 * - Two different chapters can draft at once, and the same chapter twice
 *   cannot — the per-target duplicate lock, enforced by the index.
 * - A generation that lands after the author edited does not discard that
 *   edit, and the author is not charged for the discarded draft.
 * - AI output is sanitized on the way into the database like any other
 *   untrusted text.
 * - None of it can be reached across an ownership boundary.
 *
 * Skipped unless TEST_DATABASE_URL points at a disposable database with
 * the migrations applied. See docs/testing.md.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));

/** Runs while the "model" is generating, so a test can land a write in the window. */
let duringGeneration: (() => Promise<void>) | null = null;
/** Overrides the mock's body, so a test can feed hostile output back. */
let bodyOverride: string | null = null;

vi.mock("@/lib/ai/provider", async () => {
  const { createMockProvider } = await import("@/lib/ai/providers/mock");
  const inner = createMockProvider();
  return {
    getAiProvider: () => ({
      name: "mock" as const,
      generateStructured: async (request: Parameters<typeof inner.generateStructured>[0]) => {
        const result = await inner.generateStructured(request);
        if (bodyOverride !== null && result.output && typeof result.output === "object") {
          (result.output as { body?: string }).body = bodyOverride;
        }
        if (duringGeneration) await duringGeneration();
        return result;
      },
    }),
  };
});

const { generateChapterDraft, generateChapterPart, generateSelectionEdit } =
  await import("@/lib/ai/chapter-features");
const { writeChapterContent } = await import("@/lib/manuscript/service");
const { findOwnedChapter } = await import("@/lib/db/manuscript");
const { getUsageSummary } = await import("@/lib/ai/usage-service");

describeIfDb("Phase 4 chapter generation against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;
  let manuscriptId: string;
  let chapterA: string;
  let chapterB: string;

  beforeAll(async () => {
    if (!db) return;
    process.env.AI_PROVIDER = "mock";
    process.env.AI_MONTHLY_DEFAULT_LIMIT ??= "500";

    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `gen_owner_${suffix}`, email: "gen-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `gen_intruder_${suffix}`, email: "gen-intruder@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Generation Test Book", outlineStatus: "approved" })
      .returning({ id: schema.projects.id });
    projectId = project.id;

    await db.insert(schema.bookPlans).values({ projectId, userId: ownerId });

    const [manuscript] = await db
      .insert(schema.manuscripts)
      .values({ projectId, userId: ownerId, status: "drafting" })
      .returning({ id: schema.manuscripts.id });
    manuscriptId = manuscript.id;

    const created = await db
      .insert(schema.manuscriptChapters)
      .values([
        {
          manuscriptId,
          projectId,
          userId: ownerId,
          chapterNumber: 1,
          sortOrder: 0,
          title: "First Chapter",
        },
        {
          manuscriptId,
          projectId,
          userId: ownerId,
          chapterNumber: 2,
          sortOrder: 1,
          title: "Second Chapter",
        },
      ])
      .returning({
        id: schema.manuscriptChapters.id,
        sortOrder: schema.manuscriptChapters.sortOrder,
      });
    chapterA = created.find((c) => c.sortOrder === 0)!.id;
    chapterB = created.find((c) => c.sortOrder === 1)!.id;
  });

  afterAll(async () => {
    if (!db) return;
    duringGeneration = null;
    bodyOverride = null;
    await db.delete(schema.projects).where(eq(schema.projects.userId, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool?.end();
  });

  describe("chapter drafting", () => {
    it("writes a draft, counts its words, and records the audit row", async () => {
      const result = await generateChapterDraft(chapterA, ownerId);
      expect(result.wordCount).toBeGreaterThan(0);

      const chapter = await findOwnedChapter(chapterA, ownerId);
      expect(chapter!.status).toBe("drafted");
      expect(chapter!.wordCount).toBe(result.wordCount);
      // The summary the model returned was stored on the chapter.
      expect(chapter!.summary).toBeTruthy();

      const [generation] = await db!
        .select()
        .from(schema.aiGenerations)
        .where(eq(schema.aiGenerations.id, result.generationId));
      expect(generation.status).toBe("succeeded");
      expect(generation.kind).toBe("chapter-draft-generation");
      // Keyed on the chapter, which is what lets two chapters run at once.
      expect(generation.targetId).toBe(chapterA);
    });

    it("stores prose as the rich-text subset, never as markup from the model", async () => {
      const chapter = await findOwnedChapter(chapterA, ownerId);
      // Only the seven allowed tags appear.
      const tags = Array.from(chapter!.content.matchAll(/<\/?([a-z0-9]+)/g)).map((m) => m[1]);
      for (const tag of tags) {
        expect([
          "p",
          "h2",
          "h3",
          "blockquote",
          "ul",
          "ol",
          "li",
          "strong",
          "em",
          "br",
        ]).toContain(tag);
      }
    });

    it("sanitizes hostile output before it reaches the database", async () => {
      bodyOverride = "Real prose.\n\n<script>steal()</script>\n\nMore prose.";
      try {
        await generateChapterDraft(chapterB, ownerId);
      } finally {
        bodyOverride = null;
      }

      const chapter = await findOwnedChapter(chapterB, ownerId);
      // A model is not a trusted source: its output goes through the same
      // sanitizer as anything typed into a browser.
      expect(chapter!.content).not.toContain("<script");
      expect(chapter!.content).toContain("Real prose");
    });

    it("reports gaps rather than inventing the author's material", async () => {
      const result = await generateChapterDraft(chapterA, ownerId);
      expect(Array.isArray(result.gapsToFill)).toBe(true);
      expect(result.gapsToFill.length).toBeGreaterThan(0);
    });

    it("refuses a second draft of the same chapter while one is running", async () => {
      let secondOutcome: string | null = null;
      duringGeneration = async () => {
        duringGeneration = null;
        try {
          await generateChapterDraft(chapterA, ownerId);
          secondOutcome = "allowed";
        } catch (error) {
          secondOutcome = (error as { code?: string }).code ?? "error";
        }
      };

      await generateChapterDraft(chapterA, ownerId);
      expect(secondOutcome).toBe("duplicate-request");
    });

    it("lets a different chapter draft at the same time", async () => {
      let otherOutcome: string | null = null;
      duringGeneration = async () => {
        duringGeneration = null;
        try {
          await generateChapterDraft(chapterB, ownerId);
          otherOutcome = "allowed";
        } catch (error) {
          otherOutcome = (error as { code?: string }).code ?? "error";
        }
      };

      await generateChapterDraft(chapterA, ownerId);
      // The whole point of keying the lock on the target: a book is not
      // queued behind one chapter.
      expect(otherOutcome).toBe("allowed");
    });

    it("does not discard an edit made while the draft was running", async () => {
      const before = await findOwnedChapter(chapterA, ownerId);
      const versionAtStart = before!.currentVersion;

      duringGeneration = async () => {
        duringGeneration = null;
        // The author saves while the model is still writing.
        await writeChapterContent({
          chapterId: chapterA,
          userId: ownerId,
          expectedVersion: versionAtStart,
          content: "<p>Something the author wrote mid-flight</p>",
          source: "edited",
        });
      };

      await expect(
        generateChapterDraft(chapterA, ownerId, { expectedVersion: versionAtStart }),
      ).rejects.toThrow();

      const after = await findOwnedChapter(chapterA, ownerId);
      expect(after!.content).toBe("<p>Something the author wrote mid-flight</p>");
    });

    it("refunds the usage slot when the draft was discarded", async () => {
      const chapter = await findOwnedChapter(chapterB, ownerId);
      const versionAtStart = chapter!.currentVersion;
      const before = await getUsageSummary(ownerId);

      duringGeneration = async () => {
        duringGeneration = null;
        await writeChapterContent({
          chapterId: chapterB,
          userId: ownerId,
          expectedVersion: versionAtStart,
          content: "<p>An edit that wins the race</p>",
          source: "edited",
        });
      };

      await expect(
        generateChapterDraft(chapterB, ownerId, { expectedVersion: versionAtStart }),
      ).rejects.toThrow();

      // The author kept nothing from that generation, so they were not
      // charged for it.
      const after = await getUsageSummary(ownerId);
      expect(after.used).toBe(before.used);
    });

    it("refuses to draft an approved chapter", async () => {
      await writeChapterContent({
        chapterId: chapterB,
        userId: ownerId,
        expectedVersion: null,
        content: "<p>Approved prose</p>",
        source: "edited",
      });
      await db!
        .update(schema.manuscriptChapters)
        .set({ status: "approved", approvedAt: new Date() })
        .where(eq(schema.manuscriptChapters.id, chapterB));

      await expect(generateChapterDraft(chapterB, ownerId)).rejects.toThrow();

      const chapter = await findOwnedChapter(chapterB, ownerId);
      expect(chapter!.content).toBe("<p>Approved prose</p>");

      await db!
        .update(schema.manuscriptChapters)
        .set({ status: "drafted", approvedAt: null })
        .where(eq(schema.manuscriptChapters.id, chapterB));
    });

    it("cannot be run by a non-owner", async () => {
      await expect(generateChapterDraft(chapterA, intruderId)).rejects.toThrow();
    });
  });

  describe("chapter parts", () => {
    it("returns a proposal without touching the chapter", async () => {
      const before = await findOwnedChapter(chapterA, ownerId);
      const result = await generateChapterPart(chapterA, ownerId, "introduction");

      expect(result.proposal).toContain("<p>");
      const after = await findOwnedChapter(chapterA, ownerId);
      // Nothing is written: the author decides where it goes.
      expect(after!.content).toBe(before!.content);
      expect(after!.currentVersion).toBe(before!.currentVersion);
    });

    it("records the right kind for each part", async () => {
      const intro = await generateChapterPart(chapterA, ownerId, "conclusion");
      const [generation] = await db!
        .select()
        .from(schema.aiGenerations)
        .where(eq(schema.aiGenerations.id, intro.generationId));
      expect(generation.kind).toBe("chapter-conclusion-generation");
    });
  });

  describe("selection editing", () => {
    it("returns a suggestion without changing the manuscript", async () => {
      await writeChapterContent({
        chapterId: chapterA,
        userId: ownerId,
        expectedVersion: null,
        content: "<p>A distinctive sentence the author wants edited.</p>",
        source: "edited",
      });
      const before = await findOwnedChapter(chapterA, ownerId);

      const result = await generateSelectionEdit({
        chapterId: chapterA,
        userId: ownerId,
        action: "shorten",
        selection: "A distinctive sentence the author wants edited.",
      });
      expect(result.revised).toBeTruthy();
      expect(result.explanation).toBeTruthy();

      const after = await findOwnedChapter(chapterA, ownerId);
      // The manuscript is untouched until the author accepts.
      expect(after!.content).toBe(before!.content);
      expect(after!.currentVersion).toBe(before!.currentVersion);
    });

    it("refuses a selection that is not in the chapter", async () => {
      // Without this, a client could pass any text as "the selection" and
      // have it processed under this book's context.
      await expect(
        generateSelectionEdit({
          chapterId: chapterA,
          userId: ownerId,
          action: "rewrite",
          selection: "Text that appears nowhere in this manuscript at all.",
        }),
      ).rejects.toThrow();
    });

    it("does not charge for a rejected selection", async () => {
      const before = await getUsageSummary(ownerId);
      await expect(
        generateSelectionEdit({
          chapterId: chapterA,
          userId: ownerId,
          action: "rewrite",
          selection: "Also not in the manuscript.",
        }),
      ).rejects.toThrow();
      const after = await getUsageSummary(ownerId);
      // The guard runs before the gateway, so no slot was ever reserved.
      expect(after.used).toBe(before.used);
    });

    it("maps each action to its own generation kind", async () => {
      const selection = "A distinctive sentence the author wants edited.";
      const expectations: [Parameters<typeof generateSelectionEdit>[0]["action"], string][] = [
        ["rewrite", "rewrite-selection"],
        ["grammar", "grammar-improvement"],
        ["tone", "tone-adjustment"],
      ];

      for (const [action, kind] of expectations) {
        const result = await generateSelectionEdit({
          chapterId: chapterA,
          userId: ownerId,
          action,
          selection,
        });
        const [generation] = await db!
          .select()
          .from(schema.aiGenerations)
          .where(eq(schema.aiGenerations.id, result.generationId));
        expect(generation.kind).toBe(kind);
      }
    });

    it("cannot be run against another author's chapter", async () => {
      await expect(
        generateSelectionEdit({
          chapterId: chapterA,
          userId: intruderId,
          action: "rewrite",
          selection: "anything",
        }),
      ).rejects.toThrow();
    });
  });

  describe("audit trail", () => {
    it("never stores chapter prose on the generation row", async () => {
      const rows = await db!
        .select()
        .from(schema.aiGenerations)
        .where(
          and(
            eq(schema.aiGenerations.projectId, projectId),
            eq(schema.aiGenerations.userId, ownerId),
          ),
        );
      expect(rows.length).toBeGreaterThan(0);
      // The audit table is metadata only. Reading history must never
      // expose manuscript material.
      for (const row of rows) {
        const serialized = JSON.stringify(row);
        expect(serialized).not.toContain("distinctive sentence");
        expect(serialized).not.toContain("Real prose");
      }
    });
  });
});
