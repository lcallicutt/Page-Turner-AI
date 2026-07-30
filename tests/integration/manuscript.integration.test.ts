import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, asc, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Phase 4 integration tests against a real PostgreSQL database.
 *
 * The claims worth proving here are the ones reasoning alone gets wrong:
 * that concurrent chapter saves cannot lose an author's work, that
 * restoring is genuinely non-destructive, that word counts are recomputed
 * rather than accepted, and that none of it can be reached across an
 * ownership boundary. Skipped unless TEST_DATABASE_URL points at a
 * disposable database with the migrations applied. See docs/testing.md.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));

const {
  composeChapterFromSections,
  initializeManuscript,
  detectOutlineDrift,
  restoreChapterVersion,
  setChapterApproval,
  syncManuscriptStatus,
  writeChapterContent,
  writeSectionContent,
} = await import("@/lib/manuscript/service");
const { findOwnedChapter, listChapterSummaries, listChapterSources } =
  await import("@/lib/db/manuscript");

describeIfDb("Phase 4 manuscript against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;
  let intruderProjectId: string;
  let outlineId: string;

  beforeAll(async () => {
    if (!db) return;
    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;

    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `ms_owner_${suffix}`, email: "ms-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `ms_intruder_${suffix}`, email: "ms-intruder@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({
        userId: ownerId,
        title: "Manuscript Test Book",
        outlineStatus: "approved",
        outlineApprovedAt: new Date(),
      })
      .returning({ id: schema.projects.id });
    projectId = project.id;

    const [otherProject] = await db
      .insert(schema.projects)
      .values({ userId: intruderId, title: "Intruder Book" })
      .returning({ id: schema.projects.id });
    intruderProjectId = otherProject.id;

    await db.insert(schema.bookPlans).values({
      projectId,
      userId: ownerId,
      targetWordCount: 30000,
    });

    const [outline] = await db
      .insert(schema.outlines)
      .values({
        projectId,
        userId: ownerId,
        version: 1,
        source: "generated",
        isCurrent: true,
        introductionSummary: "Intro",
      })
      .returning({ id: schema.outlines.id });
    outlineId = outline.id;

    await db.insert(schema.outlineChapters).values([
      {
        outlineId,
        projectId,
        userId: ownerId,
        chapterNumber: 1,
        sortOrder: 0,
        title: "Getting Started",
        summary: "The opening chapter",
        estimatedWordCount: 2500,
        sections: [
          { title: "Why this matters", summary: "Motivation" },
          { title: "The first step", summary: "Action" },
        ],
      },
      {
        outlineId,
        projectId,
        userId: ownerId,
        chapterNumber: 2,
        sortOrder: 1,
        title: "Going Deeper",
        summary: "The second chapter",
        estimatedWordCount: 3000,
        sections: null,
      },
    ]);
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(schema.projects).where(eq(schema.projects.userId, ownerId));
    await db.delete(schema.projects).where(eq(schema.projects.userId, intruderId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool?.end();
  });

  // -------------------------------------------------------------------
  // Initialization
  // -------------------------------------------------------------------

  describe("initialization", () => {
    it("seeds chapters and sections from the approved outline", async () => {
      const outcome = await initializeManuscript(projectId, ownerId);
      expect(outcome.kind).toBe("initialized");

      const chapters = await listChapterSummaries(projectId, ownerId);
      expect(chapters.map((c) => c.title)).toEqual(["Getting Started", "Going Deeper"]);
      // Target word counts come from the outline, not from a client.
      expect(chapters[0].targetWordCount).toBe(2500);
      // Chapters start empty: the outline supplies structure, the author
      // supplies the words.
      expect(chapters.every((c) => c.wordCount === 0)).toBe(true);
      expect(chapters.every((c) => c.status === "not-started")).toBe(true);

      const sections = await db!
        .select()
        .from(schema.chapterSections)
        .where(eq(schema.chapterSections.chapterId, chapters[0].id))
        .orderBy(asc(schema.chapterSections.sortOrder));
      expect(sections.map((s) => s.title)).toEqual(["Why this matters", "The first step"]);
    });

    it("is idempotent — a second call does not duplicate the workspace", async () => {
      const again = await initializeManuscript(projectId, ownerId);
      expect(again.kind).toBe("already-initialized");

      const chapters = await listChapterSummaries(projectId, ownerId);
      expect(chapters).toHaveLength(2);
    });

    it("survives two simultaneous initializations", async () => {
      const [freshProject] = await db!
        .insert(schema.projects)
        .values({
          userId: ownerId,
          title: "Race Book",
          outlineStatus: "approved",
        })
        .returning({ id: schema.projects.id });
      const [freshOutline] = await db!
        .insert(schema.outlines)
        .values({
          projectId: freshProject.id,
          userId: ownerId,
          version: 1,
          source: "generated",
          isCurrent: true,
        })
        .returning({ id: schema.outlines.id });
      await db!.insert(schema.outlineChapters).values({
        outlineId: freshOutline.id,
        projectId: freshProject.id,
        userId: ownerId,
        chapterNumber: 1,
        sortOrder: 0,
        title: "Only Chapter",
      });

      const results = await Promise.allSettled([
        initializeManuscript(freshProject.id, ownerId),
        initializeManuscript(freshProject.id, ownerId),
      ]);
      const kinds = results
        .filter((r) => r.status === "fulfilled")
        .map((r) => (r as PromiseFulfilledResult<{ kind: string }>).value.kind);
      // Exactly one workspace exists no matter how the two interleaved.
      expect(kinds.filter((k) => k === "initialized").length).toBeLessThanOrEqual(1);

      const workspaces = await db!
        .select()
        .from(schema.manuscripts)
        .where(eq(schema.manuscripts.projectId, freshProject.id));
      expect(workspaces).toHaveLength(1);

      const chapters = await listChapterSummaries(freshProject.id, ownerId);
      expect(chapters).toHaveLength(1);
    });

    it("refuses to start from an outline that is not approved", async () => {
      const [draftProject] = await db!
        .insert(schema.projects)
        .values({ userId: ownerId, title: "Draft Book", outlineStatus: "draft" })
        .returning({ id: schema.projects.id });

      const outcome = await initializeManuscript(draftProject.id, ownerId);
      expect(outcome.kind).toBe("outline-not-approved");
    });

    it("gives a non-owner the same not-found as a missing project", async () => {
      const outcome = await initializeManuscript(projectId, intruderId);
      expect(outcome.kind).toBe("not-found");

      const missing = await initializeManuscript(
        "00000000-0000-4000-8000-000000000000",
        intruderId,
      );
      expect(missing.kind).toBe("not-found");
    });

    it("reports outline drift without acting on it", async () => {
      const before = await detectOutlineDrift(projectId, ownerId);
      expect(before.drifted).toBe(false);

      // The author revises their outline after starting to write.
      await db!
        .update(schema.outlines)
        .set({ isCurrent: false })
        .where(eq(schema.outlines.id, outlineId));
      const [v2] = await db!
        .insert(schema.outlines)
        .values({
          projectId,
          userId: ownerId,
          version: 2,
          source: "edited",
          isCurrent: true,
        })
        .returning({ id: schema.outlines.id });

      const after = await detectOutlineDrift(projectId, ownerId);
      expect(after.drifted).toBe(true);
      expect(after.seededVersion).toBe(1);
      expect(after.currentVersion).toBe(2);

      // Crucially, the chapters the author has been writing are untouched.
      const chapters = await listChapterSummaries(projectId, ownerId);
      expect(chapters).toHaveLength(2);

      // Put the outline back for the remaining tests.
      await db!.delete(schema.outlines).where(eq(schema.outlines.id, v2.id));
      await db!
        .update(schema.outlines)
        .set({ isCurrent: true })
        .where(eq(schema.outlines.id, outlineId));
    });
  });

  // -------------------------------------------------------------------
  // Chapter writes and concurrency
  // -------------------------------------------------------------------

  describe("chapter writes", () => {
    let chapterId: string;

    beforeEach(async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      chapterId = chapters[0].id;
    });

    it("recomputes the word count from the stored body", async () => {
      const chapter = await findOwnedChapter(chapterId, ownerId);
      const outcome = await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: chapter!.currentVersion,
        content: "<p>One two three four five</p>",
        source: "edited",
        status: "drafting",
      });
      expect(outcome.kind).toBe("saved");
      if (outcome.kind !== "saved") return;
      expect(outcome.wordCount).toBe(5);

      const stored = await findOwnedChapter(chapterId, ownerId);
      expect(stored!.wordCount).toBe(5);
    });

    it("sanitizes content on the way in, even from a trusted caller", async () => {
      const chapter = await findOwnedChapter(chapterId, ownerId);
      await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: chapter!.currentVersion,
        content: '<p onclick="x()">Clean</p><script>steal()</script>',
        source: "edited",
      });

      const stored = await findOwnedChapter(chapterId, ownerId);
      expect(stored!.content).toBe("<p>Clean</p>");
      expect(stored!.content).not.toContain("script");
      expect(stored!.content).not.toContain("onclick");
    });

    it("refuses a save that names a version the chapter has moved past", async () => {
      const chapter = await findOwnedChapter(chapterId, ownerId);
      const staleVersion = chapter!.currentVersion;

      const first = await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: staleVersion,
        content: "<p>The newer text</p>",
        source: "edited",
      });
      expect(first.kind).toBe("saved");

      // A second tab still holding the old version tries to save.
      const second = await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: staleVersion,
        content: "<p>Older text from another tab</p>",
        source: "edited",
      });
      expect(second.kind).toBe("stale");

      // The newer text survived; the stale write did not land.
      const stored = await findOwnedChapter(chapterId, ownerId);
      expect(stored!.content).toBe("<p>The newer text</p>");
    });

    it("lets exactly one of two simultaneous saves win, and loses no text", async () => {
      const chapter = await findOwnedChapter(chapterId, ownerId);
      const version = chapter!.currentVersion;

      const [a, b] = await Promise.all([
        writeChapterContent({
          chapterId,
          userId: ownerId,
          expectedVersion: version,
          content: "<p>Version A</p>",
          source: "edited",
        }),
        writeChapterContent({
          chapterId,
          userId: ownerId,
          expectedVersion: version,
          content: "<p>Version B</p>",
          source: "edited",
        }),
      ]);

      const kinds = [a.kind, b.kind].sort();
      expect(kinds).toEqual(["saved", "stale"]);

      // The winner's text is what is stored, and it has a version row.
      const stored = await findOwnedChapter(chapterId, ownerId);
      expect(["<p>Version A</p>", "<p>Version B</p>"]).toContain(stored!.content);

      const versions = await db!
        .select()
        .from(schema.chapterVersions)
        .where(
          and(
            eq(schema.chapterVersions.chapterId, chapterId),
            eq(schema.chapterVersions.version, stored!.currentVersion),
          ),
        );
      expect(versions).toHaveLength(1);
      expect(versions[0].content).toBe(stored!.content);
    });

    it("records version N as the text that was current at version N", async () => {
      const chapter = await findOwnedChapter(chapterId, ownerId);
      const saved = await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: chapter!.currentVersion,
        content: "<p>Distinctive marker text</p>",
        source: "edited",
      });
      expect(saved.kind).toBe("saved");
      if (saved.kind !== "saved") return;

      const [row] = await db!
        .select()
        .from(schema.chapterVersions)
        .where(
          and(
            eq(schema.chapterVersions.chapterId, chapterId),
            eq(schema.chapterVersions.version, saved.version),
          ),
        );
      // Not the text it replaced — the text it became. An author who
      // restores "the version labelled N" gets what they saw labelled N.
      expect(row.content).toBe("<p>Distinctive marker text</p>");
    });

    it("cannot be written by a non-owner", async () => {
      const before = await findOwnedChapter(chapterId, ownerId);
      const outcome = await writeChapterContent({
        chapterId,
        userId: intruderId,
        expectedVersion: before!.currentVersion,
        content: "<p>Intruder text</p>",
        source: "edited",
      });
      expect(outcome.kind).toBe("not-found");

      const after = await findOwnedChapter(chapterId, ownerId);
      expect(after!.content).toBe(before!.content);
    });

    it("is invisible to a non-owner reading it", async () => {
      expect(await findOwnedChapter(chapterId, intruderId)).toBeNull();
      expect(await listChapterSummaries(projectId, intruderId)).toEqual([]);
    });
  });

  // -------------------------------------------------------------------
  // Versions and restore
  // -------------------------------------------------------------------

  describe("versions", () => {
    let chapterId: string;

    beforeEach(async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      chapterId = chapters[1].id;
    });

    it("restores an earlier version without discarding the newer one", async () => {
      const start = await findOwnedChapter(chapterId, ownerId);
      const first = await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: start!.currentVersion,
        content: "<p>The original draft</p>",
        source: "generated",
      });
      expect(first.kind).toBe("saved");
      if (first.kind !== "saved") return;
      const originalVersion = first.version;

      const mid = await findOwnedChapter(chapterId, ownerId);
      await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: mid!.currentVersion,
        content: "<p>A rewrite the author later regrets</p>",
        source: "edited",
      });

      const restored = await restoreChapterVersion(chapterId, ownerId, originalVersion);
      expect(restored.kind).toBe("restored");

      const stored = await findOwnedChapter(chapterId, ownerId);
      expect(stored!.content).toBe("<p>The original draft</p>");

      // The regretted rewrite is still in history — restoring is
      // non-destructive, so the author can restore their way back out.
      const all = await db!
        .select()
        .from(schema.chapterVersions)
        .where(eq(schema.chapterVersions.chapterId, chapterId));
      expect(all.some((v) => v.content.includes("regrets"))).toBe(true);
    });

    it("advances the version counter rather than rewinding it", async () => {
      const before = await findOwnedChapter(chapterId, ownerId);
      const restored = await restoreChapterVersion(chapterId, ownerId, 1);
      expect(restored.kind).toBe("restored");
      const after = await findOwnedChapter(chapterId, ownerId);
      expect(after!.currentVersion).toBe(before!.currentVersion + 1);
    });

    it("refuses a version that does not exist", async () => {
      const outcome = await restoreChapterVersion(chapterId, ownerId, 9999);
      expect(outcome.kind).toBe("missing");
    });

    it("cannot be restored by a non-owner", async () => {
      const outcome = await restoreChapterVersion(chapterId, intruderId, 1);
      expect(outcome.kind).toBe("not-found");
    });

    it("does not leak another author's versions", async () => {
      const rows = await db!
        .select()
        .from(schema.chapterVersions)
        .where(
          and(
            eq(schema.chapterVersions.chapterId, chapterId),
            eq(schema.chapterVersions.userId, intruderId),
          ),
        );
      expect(rows).toEqual([]);
    });
  });

  // -------------------------------------------------------------------
  // Approval
  // -------------------------------------------------------------------

  describe("approval", () => {
    it("refuses to approve an empty chapter", async () => {
      const [empty] = await db!
        .insert(schema.manuscriptChapters)
        .values({
          manuscriptId: (
            await db!
              .select({ id: schema.manuscripts.id })
              .from(schema.manuscripts)
              .where(eq(schema.manuscripts.projectId, projectId))
          )[0].id,
          projectId,
          userId: ownerId,
          chapterNumber: 99,
          sortOrder: 99,
          title: "Empty Chapter",
        })
        .returning({ id: schema.manuscriptChapters.id });

      const outcome = await setChapterApproval(empty.id, ownerId, true);
      expect(outcome.kind).toBe("empty");

      await db!
        .delete(schema.manuscriptChapters)
        .where(eq(schema.manuscriptChapters.id, empty.id));
    });

    it("blocks edits to an approved chapter until it is reopened", async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      const chapterId = chapters[0].id;

      const current = await findOwnedChapter(chapterId, ownerId);
      await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: current!.currentVersion,
        content: "<p>Finished prose worth protecting</p>",
        source: "edited",
      });

      const approved = await setChapterApproval(chapterId, ownerId, true);
      expect(approved.kind).toBe("approved");

      const blocked = await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: null,
        content: "<p>An accidental overwrite</p>",
        source: "edited",
      });
      expect(blocked.kind).toBe("approved");

      const stored = await findOwnedChapter(chapterId, ownerId);
      expect(stored!.content).toBe("<p>Finished prose worth protecting</p>");

      // Reopening restores the ability to edit.
      await setChapterApproval(chapterId, ownerId, false);
      const allowed = await writeChapterContent({
        chapterId,
        userId: ownerId,
        expectedVersion: null,
        content: "<p>A deliberate revision</p>",
        source: "edited",
      });
      expect(allowed.kind).toBe("saved");
    });

    it("cannot be approved by a non-owner", async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      const outcome = await setChapterApproval(chapters[0].id, intruderId, true);
      expect(outcome.kind).toBe("not-found");
    });

    it("marks the manuscript complete only when every chapter is approved", async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      for (const chapter of chapters) {
        const current = await findOwnedChapter(chapter.id, ownerId);
        if (current!.status === "approved") continue;
        await writeChapterContent({
          chapterId: chapter.id,
          userId: ownerId,
          expectedVersion: null,
          content: "<p>Some real prose for this chapter</p>",
          source: "edited",
        });
        await setChapterApproval(chapter.id, ownerId, true);
      }
      await syncManuscriptStatus(projectId, ownerId);

      const [manuscript] = await db!
        .select()
        .from(schema.manuscripts)
        .where(eq(schema.manuscripts.projectId, projectId));
      expect(manuscript.status).toBe("complete");

      // Reopening one chapter drops the manuscript back out of complete.
      await setChapterApproval(chapters[0].id, ownerId, false);
      await syncManuscriptStatus(projectId, ownerId);
      const [after] = await db!
        .select()
        .from(schema.manuscripts)
        .where(eq(schema.manuscripts.projectId, projectId));
      expect(after.status).not.toBe("complete");
    });
  });

  // -------------------------------------------------------------------
  // Sections and sources
  // -------------------------------------------------------------------

  describe("sections", () => {
    it("recomputes a section's word count and composes them in order", async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      const sections = await db!
        .select()
        .from(schema.chapterSections)
        .where(eq(schema.chapterSections.chapterId, chapters[0].id))
        .orderBy(asc(schema.chapterSections.sortOrder));
      expect(sections.length).toBeGreaterThanOrEqual(2);

      await writeSectionContent({
        sectionId: sections[0].id,
        userId: ownerId,
        content: "<p>First section body</p>",
      });
      await writeSectionContent({
        sectionId: sections[1].id,
        userId: ownerId,
        content: "<p>Second section body</p>",
      });

      const [stored] = await db!
        .select()
        .from(schema.chapterSections)
        .where(eq(schema.chapterSections.id, sections[0].id));
      expect(stored.wordCount).toBe(3);
      expect(stored.status).toBe("drafted");

      const composed = composeChapterFromSections([
        { title: sections[0].title, content: "<p>First section body</p>" },
        { title: sections[1].title, content: "<p>Second section body</p>" },
      ]);
      expect(composed.indexOf("First section body")).toBeLessThan(
        composed.indexOf("Second section body"),
      );
      expect(composed).toContain(`<h3>${sections[0].title}</h3>`);
    });

    it("cannot be written by a non-owner", async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      const [section] = await db!
        .select()
        .from(schema.chapterSections)
        .where(eq(schema.chapterSections.chapterId, chapters[0].id))
        .limit(1);

      const result = await writeSectionContent({
        sectionId: section.id,
        userId: intruderId,
        content: "<p>Intruder</p>",
      });
      expect(result).toBeNull();
    });
  });

  describe("sources", () => {
    it("never returns a source belonging to a different project", async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      const chapterId = chapters[0].id;

      const [mine] = await db!
        .insert(schema.projectSources)
        .values({
          projectId,
          userId: ownerId,
          title: "My interview note",
          content: "Private material from my own research",
        })
        .returning({ id: schema.projectSources.id });

      const [theirs] = await db!
        .insert(schema.projectSources)
        .values({
          projectId: intruderProjectId,
          userId: intruderId,
          title: "Someone else's note",
          content: "Material that must never reach my prompts",
        })
        .returning({ id: schema.projectSources.id });

      await db!.insert(schema.chapterSourceLinks).values({
        chapterId,
        sourceId: mine.id,
        projectId,
        userId: ownerId,
      });

      // Even if a link row somehow pointed at a foreign source, the join
      // demands the source share the chapter's project and owner.
      await db!.insert(schema.chapterSourceLinks).values({
        chapterId,
        sourceId: theirs.id,
        projectId,
        userId: ownerId,
      });

      const linked = await listChapterSources(chapterId, ownerId);
      expect(linked.map((l) => l.source.title)).toEqual(["My interview note"]);
      expect(linked.some((l) => l.source.content.includes("never reach"))).toBe(false);
    });

    it("returns nothing for a non-owner", async () => {
      const chapters = await listChapterSummaries(projectId, ownerId);
      expect(await listChapterSources(chapters[0].id, intruderId)).toEqual([]);
    });
  });
});
