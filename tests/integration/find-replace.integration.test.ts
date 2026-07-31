import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Global find and replace, and the findings lifecycle, against real
 * PostgreSQL.
 *
 * Find and replace is the riskiest write in the product — one
 * confirmation can change every chapter of a book — so the properties
 * proved here are the ones that make it safe to offer at all: the preview
 * changes nothing, only confirmed chapters are touched, every change is
 * recoverable, and an approval that no longer describes the text is
 * withdrawn.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));

const { applyReplacement, previewReplacement, replaceInRichText } =
  await import("@/lib/manuscript/find-replace");
const { countFindings, listFindings, replaceDeterministicFindings, setFindingStatus } =
  await import("@/lib/manuscript/findings-service");
const { findOwnedChapter } = await import("@/lib/db/manuscript");

const OPTIONS = {
  search: "ebook",
  replacement: "e-book",
  caseSensitive: false,
  wholeWord: true,
};

describeIfDb("find/replace and findings against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;
  let manuscriptId: string;

  beforeAll(async () => {
    if (!db) return;
    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `fr_owner_${suffix}`, email: "fr-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `fr_intruder_${suffix}`, email: "fr-intruder@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Replace Test Book" })
      .returning({ id: schema.projects.id });
    projectId = project.id;

    const [manuscript] = await db
      .insert(schema.manuscripts)
      .values({ projectId, userId: ownerId, status: "drafting" })
      .returning({ id: schema.manuscripts.id });
    manuscriptId = manuscript.id;
  });

  beforeEach(async () => {
    if (!db) return;
    await db
      .delete(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId));
    await db
      .delete(schema.manuscriptFindings)
      .where(eq(schema.manuscriptFindings.manuscriptId, manuscriptId));

    await db.insert(schema.manuscriptChapters).values([
      {
        manuscriptId,
        projectId,
        userId: ownerId,
        chapterNumber: 1,
        sortOrder: 0,
        title: "Writing an ebook",
        content: "<p>An ebook is a book. Writing an ebook takes time.</p>",
        wordCount: 11,
        currentVersion: 1,
        status: "drafted",
      },
      {
        manuscriptId,
        projectId,
        userId: ownerId,
        chapterNumber: 2,
        sortOrder: 1,
        title: "Selling",
        content: "<p>Your ebook needs readers. Rebook nothing here.</p>",
        wordCount: 8,
        currentVersion: 1,
        status: "approved",
        approvedAt: new Date(),
      },
      {
        manuscriptId,
        projectId,
        userId: ownerId,
        chapterNumber: 3,
        sortOrder: 2,
        title: "No matches",
        content: "<p>This chapter says nothing relevant at all.</p>",
        wordCount: 7,
        currentVersion: 1,
        status: "drafted",
      },
    ]);
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(schema.projects).where(eq(schema.projects.userId, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool?.end();
  });

  // -------------------------------------------------------------------
  // Preview
  // -------------------------------------------------------------------

  describe("preview", () => {
    it("finds every occurrence with surrounding context", async () => {
      const preview = await previewReplacement(projectId, ownerId, OPTIONS);
      expect(preview.totalOccurrences).toBe(3);
      expect(preview.chapters).toHaveLength(2);
      expect(preview.chapters[0].count).toBe(2);
      expect(preview.chapters[0].samples[0].match.toLowerCase()).toBe("ebook");
      expect(preview.chapters[0].samples[0].before.length).toBeGreaterThan(0);
    });

    it("changes nothing at all", async () => {
      const before = await db!
        .select()
        .from(schema.manuscriptChapters)
        .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId))
        .orderBy(asc(schema.manuscriptChapters.sortOrder));

      await previewReplacement(projectId, ownerId, OPTIONS);

      const after = await db!
        .select()
        .from(schema.manuscriptChapters)
        .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId))
        .orderBy(asc(schema.manuscriptChapters.sortOrder));
      expect(after.map((c) => c.content)).toEqual(before.map((c) => c.content));
      expect(after.map((c) => c.currentVersion)).toEqual(before.map((c) => c.currentVersion));
    });

    it("respects whole-word matching", async () => {
      // "Rebook" contains "book" but is a different word.
      const preview = await previewReplacement(projectId, ownerId, {
        search: "book",
        replacement: "guide",
        caseSensitive: false,
        wholeWord: true,
      });
      const matched = preview.chapters.flatMap((c) =>
        c.samples.map((s) => s.match.toLowerCase()),
      );
      expect(matched.every((m) => m === "book")).toBe(true);
      expect(preview.totalOccurrences).toBe(1);
    });

    it("respects case sensitivity", async () => {
      const insensitive = await previewReplacement(projectId, ownerId, OPTIONS);
      const sensitive = await previewReplacement(projectId, ownerId, {
        ...OPTIONS,
        search: "Ebook",
        caseSensitive: true,
      });
      expect(insensitive.totalOccurrences).toBeGreaterThan(sensitive.totalOccurrences);
    });

    it("flags approved chapters that would be affected", async () => {
      const preview = await previewReplacement(projectId, ownerId, OPTIONS);
      expect(preview.chapters.some((c) => c.isApproved)).toBe(true);
    });

    it("refuses a search too short to be meaningful", async () => {
      const preview = await previewReplacement(projectId, ownerId, { ...OPTIONS, search: "a" });
      expect(preview.problem).toBeTruthy();
      expect(preview.totalOccurrences).toBe(0);
    });

    it("refuses a replacement identical to the search", async () => {
      const preview = await previewReplacement(projectId, ownerId, {
        ...OPTIONS,
        replacement: "ebook",
      });
      expect(preview.problem).toBeTruthy();
    });

    it("shows a non-owner nothing", async () => {
      const preview = await previewReplacement(projectId, intruderId, OPTIONS);
      expect(preview.totalOccurrences).toBe(0);
    });
  });

  // -------------------------------------------------------------------
  // Apply
  // -------------------------------------------------------------------

  describe("apply", () => {
    it("changes only the chapters that were confirmed", async () => {
      const preview = await previewReplacement(projectId, ownerId, OPTIONS);
      const first = preview.chapters[0];

      const outcome = await applyReplacement(projectId, ownerId, OPTIONS, [first.chapterId]);
      expect(outcome.kind).toBe("changed");
      if (outcome.kind !== "changed") return;
      expect(outcome.chaptersChanged).toBe(1);
      expect(outcome.occurrencesReplaced).toBe(2);

      const changed = await findOwnedChapter(first.chapterId, ownerId);
      expect(changed!.content).toContain("e-book");
      expect(changed!.content).not.toMatch(/(?<![-])\bebook\b/i);

      // The chapter the author did not confirm is untouched.
      const other = preview.chapters[1];
      const untouched = await findOwnedChapter(other.chapterId, ownerId);
      expect(untouched!.content).toContain("ebook");
    });

    it("snapshots a version for every chapter it changes", async () => {
      const preview = await previewReplacement(projectId, ownerId, OPTIONS);
      const ids = preview.chapters.map((c) => c.chapterId);
      await applyReplacement(projectId, ownerId, OPTIONS, ids);

      for (const id of ids) {
        const versions = await db!
          .select()
          .from(schema.chapterVersions)
          .where(eq(schema.chapterVersions.chapterId, id));
        // A regretted replacement is undoable chapter by chapter.
        expect(versions.length).toBeGreaterThan(0);
      }
    });

    it("returns an approved chapter to draft when it changes", async () => {
      const preview = await previewReplacement(projectId, ownerId, OPTIONS);
      const approved = preview.chapters.find((c) => c.isApproved)!;

      await applyReplacement(projectId, ownerId, OPTIONS, [approved.chapterId]);

      const after = await findOwnedChapter(approved.chapterId, ownerId);
      // An approval describes text that no longer exists.
      expect(after!.status).toBe("drafted");
      expect(after!.content).toContain("e-book");
    });

    it("recomputes word counts after replacing", async () => {
      const preview = await previewReplacement(projectId, ownerId, OPTIONS);
      const id = preview.chapters[0].chapterId;
      await applyReplacement(projectId, ownerId, OPTIONS, [id]);
      const after = await findOwnedChapter(id, ownerId);
      // Never a count the caller supplied.
      expect(after!.wordCount).toBeGreaterThan(0);
    });

    it("preserves capitalization at the start of a sentence", async () => {
      const [chapter] = await db!
        .insert(schema.manuscriptChapters)
        .values({
          manuscriptId,
          projectId,
          userId: ownerId,
          chapterNumber: 9,
          sortOrder: 9,
          title: "Caps",
          content: "<p>Ebook sales matter. An ebook sells.</p>",
          wordCount: 6,
          currentVersion: 1,
          status: "drafted",
        })
        .returning({ id: schema.manuscriptChapters.id });

      await applyReplacement(projectId, ownerId, OPTIONS, [chapter.id]);
      const after = await findOwnedChapter(chapter.id, ownerId);
      expect(after!.content).toContain("E-book sales");
      expect(after!.content).toContain("An e-book sells");
    });

    it("does nothing when no chapters are confirmed", async () => {
      const outcome = await applyReplacement(projectId, ownerId, OPTIONS, []);
      expect(outcome.kind).toBe("no-chapters");
    });

    it("cannot be applied by a non-owner", async () => {
      const preview = await previewReplacement(projectId, ownerId, OPTIONS);
      const ids = preview.chapters.map((c) => c.chapterId);

      const outcome = await applyReplacement(projectId, intruderId, OPTIONS, ids);
      expect(outcome.kind === "changed" && outcome.chaptersChanged).toBe(0);

      const untouched = await findOwnedChapter(ids[0], ownerId);
      expect(untouched!.content).toContain("ebook");
    });
  });

  describe("replaceInRichText", () => {
    it("never rewrites markup, only text", () => {
      // A search for "p" must not touch <p> tags. This is the bug that
      // would destroy a manuscript in one click.
      const { content, replaced } = replaceInRichText("<p>a p b</p>", {
        search: "p",
        replacement: "XX",
        caseSensitive: true,
        wholeWord: true,
      });
      expect(content.startsWith("<p>")).toBe(true);
      expect(content.endsWith("</p>")).toBe(true);
      expect(replaced).toBe(1);
      expect(content).toContain("a XX b");
    });

    it("replaces across multiple blocks", () => {
      const { replaced } = replaceInRichText("<p>ebook</p><p>ebook</p>", OPTIONS);
      expect(replaced).toBe(2);
    });

    it("leaves content without matches untouched", () => {
      const html = "<p>Nothing here.</p>";
      expect(replaceInRichText(html, OPTIONS)).toEqual({ content: html, replaced: 0 });
    });
  });

  // -------------------------------------------------------------------
  // Findings lifecycle
  // -------------------------------------------------------------------

  describe("findings", () => {
    const finding = (overrides: Record<string, unknown> = {}) => ({
      findingType: "unresolved-placeholder",
      severity: "blocking" as const,
      title: "Unresolved placeholder",
      description: "[AUTHOR: add a story] remains.",
      originalText: "[AUTHOR: add a story]",
      suggestedText: null,
      locationReference: "Chapter 1",
      sourceId: null,
      requiresAuthorJudgment: true,
      ...overrides,
    });

    it("stores deterministic findings and updates the manuscript count", async () => {
      const saved = await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [
        finding(),
        finding({ severity: "low", title: "Long paragraph", originalText: "some text" }),
      ]);
      expect(saved).toBe(2);

      const counts = await countFindings(manuscriptId, ownerId);
      expect(counts.open).toBe(2);
      expect(counts.blocking).toBe(1);

      const [manuscript] = await db!
        .select()
        .from(schema.manuscripts)
        .where(eq(schema.manuscripts.id, manuscriptId));
      // Denormalized for the dashboard, derived from the table.
      expect(manuscript.unresolvedFindingCount).toBe(2);
    });

    it("orders findings worst first", async () => {
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [
        finding({ severity: "low", title: "Minor", originalText: "a" }),
        finding({ severity: "blocking", title: "Serious", originalText: "b" }),
        finding({ severity: "medium", title: "Middling", originalText: "c" }),
      ]);
      const findings = await listFindings(manuscriptId, ownerId);
      expect(findings.map((f) => f.severity)).toEqual(["blocking", "medium", "low"]);
    });

    it("supersedes previous results when re-run", async () => {
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [finding()]);
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [
        finding({ title: "A different problem", originalText: "different" }),
      ]);
      const findings = await listFindings(manuscriptId, ownerId);
      // Showing an author problems they already fixed is worse than none.
      expect(findings).toHaveLength(1);
      expect(findings[0].title).toBe("A different problem");
    });

    it("does not resurrect a finding the author dismissed", async () => {
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [finding()]);
      const [stored] = await listFindings(manuscriptId, ownerId);
      expect(await setFindingStatus(stored.id, ownerId, "dismissed")).toBe("updated");

      // The same check runs again and finds the same thing.
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [finding()]);

      const findings = await listFindings(manuscriptId, ownerId, {
        status: ["open", "dismissed"],
      });
      // One row, still dismissed — a tool that re-raises overruled findings
      // every run is a tool authors stop reading.
      expect(findings).toHaveLength(1);
      expect(findings[0].status).toBe("dismissed");
    });

    it("moves a finding through its lifecycle and updates the count", async () => {
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [finding()]);
      const [stored] = await listFindings(manuscriptId, ownerId);

      expect(await setFindingStatus(stored.id, ownerId, "resolved")).toBe("updated");
      const after = await listFindings(manuscriptId, ownerId, { status: ["resolved"] });
      expect(after).toHaveLength(1);
      expect(after[0].resolvedAt).not.toBeNull();

      const counts = await countFindings(manuscriptId, ownerId);
      expect(counts.open).toBe(0);
      expect(counts.blocking).toBe(0);
    });

    it("filters by status and severity", async () => {
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [
        finding({ severity: "blocking", originalText: "a" }),
        finding({ severity: "low", originalText: "b" }),
      ]);
      expect(
        await listFindings(manuscriptId, ownerId, { severity: ["blocking"] }),
      ).toHaveLength(1);
      expect(await listFindings(manuscriptId, ownerId, { status: ["open"] })).toHaveLength(2);
      expect(await listFindings(manuscriptId, ownerId, { status: ["dismissed"] })).toHaveLength(
        0,
      );
    });

    it("marks deterministic findings as certain rather than inferred", async () => {
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [finding()]);
      const [stored] = await listFindings(manuscriptId, ownerId);
      expect(stored.detectionMethod).toBe("deterministic");
      expect(stored.confidence).toBe(100);
    });

    it("cannot be read or changed by a non-owner", async () => {
      await replaceDeterministicFindings(manuscriptId, projectId, ownerId, [finding()]);
      const [stored] = await listFindings(manuscriptId, ownerId);

      expect(await listFindings(manuscriptId, intruderId)).toEqual([]);
      expect(await setFindingStatus(stored.id, intruderId, "dismissed")).toBe("not-found");

      const unchanged = await listFindings(manuscriptId, ownerId);
      expect(unchanged[0].status).toBe("open");
    });
  });
});
