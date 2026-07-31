import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Applying a finding's suggestion, and replacing across matter pages —
 * the two paths added by the continuation session — against real
 * PostgreSQL.
 *
 * The property under test for apply-finding: **the suggestion lands only
 * when the quoted passage is still there verbatim, and never without a
 * version snapshot.** A suggestion applied to text that moved rewrites
 * the wrong sentence; a suggestion applied without a snapshot is an edit
 * the author cannot undo.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));

const { applyFindingSuggestion } = await import("@/lib/manuscript/findings-service");
const { applyReplacement, previewReplacement, replaceExactOnce } =
  await import("@/lib/manuscript/find-replace");

const ORIGINAL = "The feedback conversation is one managers avoid.";
const SUGGESTED = "The feedback conversation is the one most managers avoid.";
const CHAPTER_HTML = `<p>${ORIGINAL}</p><p>This chapter gives you the words.</p>`;

describe("replaceExactOnce", () => {
  it("replaces exactly one verbatim occurrence", () => {
    const html = "<p>alpha beta</p><p>alpha beta</p>";
    const { content, found } = replaceExactOnce(html, "alpha", "gamma");
    expect(found).toBe(true);
    expect(content).toBe("<p>gamma beta</p><p>alpha beta</p>");
  });

  it("reports not-found rather than guessing when the text is absent", () => {
    const { content, found } = replaceExactOnce("<p>alpha</p>", "omega", "x");
    expect(found).toBe(false);
    expect(content).toBe("<p>alpha</p>");
  });

  it("never matches inside a tag", () => {
    // "p" appears in every tag; only the text occurrence may change.
    const { content, found } = replaceExactOnce("<p>p is a letter</p>", "p is", "q is");
    expect(found).toBe(true);
    expect(content).toBe("<p>q is a letter</p>");
  });

  it("entity-escapes a replacement so text cannot become markup", () => {
    const { content } = replaceExactOnce("<p>alpha</p>", "alpha", "<script>x</script>");
    expect(content).not.toContain("<script>");
    expect(content).toContain("&lt;script&gt;");
  });
});

describeIfDb("apply-finding and matter replacement against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;
  let manuscriptId: string;
  let chapterId: string;
  let findingId: string;

  beforeAll(async () => {
    if (!db) return;
    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `af_owner_${suffix}`, email: "af-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `af_intruder_${suffix}`, email: "af-intruder@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Apply Finding Book" })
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
      .delete(schema.manuscriptFindings)
      .where(eq(schema.manuscriptFindings.manuscriptId, manuscriptId));
    await db
      .delete(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId));
    await db
      .delete(schema.frontMatterItems)
      .where(eq(schema.frontMatterItems.manuscriptId, manuscriptId));
    await db
      .delete(schema.backMatterItems)
      .where(eq(schema.backMatterItems.manuscriptId, manuscriptId));

    const [chapter] = await db
      .insert(schema.manuscriptChapters)
      .values({
        manuscriptId,
        projectId,
        userId: ownerId,
        chapterNumber: 1,
        sortOrder: 0,
        title: "The conversation",
        content: CHAPTER_HTML,
        wordCount: 15,
        status: "approved",
        currentVersion: 1,
      })
      .returning({ id: schema.manuscriptChapters.id });
    chapterId = chapter.id;

    const [finding] = await db
      .insert(schema.manuscriptFindings)
      .values({
        manuscriptId,
        projectId,
        userId: ownerId,
        chapterId,
        findingType: "possible-clarity-issue",
        severity: "medium",
        title: "Possible clarity issue",
        description: "The sentence reads ambiguously.",
        originalText: ORIGINAL,
        suggestedText: SUGGESTED,
        status: "open",
        detectionMethod: "ai",
        confidence: 70,
        requiresAuthorJudgment: 0,
      })
      .returning({ id: schema.manuscriptFindings.id });
    findingId = finding.id;
  });

  afterAll(async () => {
    if (!db || !pool) return;
    await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool.end();
  });

  it("applies the suggestion with a version snapshot and marks the finding accepted", async () => {
    if (!db) return;
    const before = await db
      .select()
      .from(schema.chapterVersions)
      .where(eq(schema.chapterVersions.chapterId, chapterId));

    const outcome = await applyFindingSuggestion(findingId, ownerId, SUGGESTED);
    expect(outcome.kind).toBe("applied");
    if (outcome.kind !== "applied") return;
    expect(outcome.edited).toBe(false);

    const [chapter] = await db
      .select()
      .from(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.id, chapterId));
    expect(chapter.content).toContain(SUGGESTED);
    expect(chapter.content).not.toContain(ORIGINAL);
    // An approval describes text that no longer exists.
    expect(chapter.status).toBe("drafted");

    // The write is recoverable: a snapshot exists that it did not before.
    const after = await db
      .select()
      .from(schema.chapterVersions)
      .where(eq(schema.chapterVersions.chapterId, chapterId));
    expect(after.length).toBeGreaterThan(before.length);

    const [finding] = await db
      .select()
      .from(schema.manuscriptFindings)
      .where(eq(schema.manuscriptFindings.id, findingId));
    expect(finding.status).toBe("accepted");
  });

  it("records an author-modified replacement as edited, not accepted", async () => {
    if (!db) return;
    const outcome = await applyFindingSuggestion(
      findingId,
      ownerId,
      "The feedback conversation is the one every manager avoids.",
    );
    expect(outcome.kind).toBe("applied");
    if (outcome.kind !== "applied") return;
    expect(outcome.edited).toBe(true);

    const [finding] = await db
      .select()
      .from(schema.manuscriptFindings)
      .where(eq(schema.manuscriptFindings.id, findingId));
    expect(finding.status).toBe("edited");
  });

  it("refuses when the quoted passage has changed, and changes nothing", async () => {
    if (!db) return;
    await db
      .update(schema.manuscriptChapters)
      .set({ content: "<p>The author rewrote this entirely.</p>" })
      .where(eq(schema.manuscriptChapters.id, chapterId));

    const outcome = await applyFindingSuggestion(findingId, ownerId, SUGGESTED);
    expect(outcome.kind).toBe("text-changed");

    const [chapter] = await db
      .select()
      .from(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.id, chapterId));
    expect(chapter.content).toBe("<p>The author rewrote this entirely.</p>");

    const [finding] = await db
      .select()
      .from(schema.manuscriptFindings)
      .where(eq(schema.manuscriptFindings.id, findingId));
    // Still open — nothing happened, and the finding must not pretend
    // otherwise.
    expect(finding.status).toBe("open");
  });

  it("is invisible to another user", async () => {
    if (!db) return;
    const outcome = await applyFindingSuggestion(findingId, intruderId, SUGGESTED);
    expect(outcome.kind).toBe("not-found");

    const [chapter] = await db
      .select()
      .from(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.id, chapterId));
    expect(chapter.content).toBe(CHAPTER_HTML);
  });

  it("neutralizes markup smuggled through the replacement text", async () => {
    if (!db) return;
    const outcome = await applyFindingSuggestion(
      findingId,
      ownerId,
      'A plain sentence <script>alert("x")</script> with a payload.',
    );
    expect(outcome.kind).toBe("applied");

    const [chapter] = await db
      .select()
      .from(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.id, chapterId));
    // Escaped at insertion and re-sanitized by the write path — either
    // way, no script element exists in the stored content.
    expect(chapter.content).not.toContain("<script>");
  });

  it("searches matter pages only when asked, and replaces only what was confirmed", async () => {
    if (!db) return;
    const [page] = await db
      .insert(schema.frontMatterItems)
      .values({
        manuscriptId,
        projectId,
        userId: ownerId,
        itemType: "preface",
        title: "Preface",
        content: "<p>Why I wrote about the feedback conversation.</p>",
        sortOrder: 0,
        isEnabled: true,
        includeInToc: true,
      })
      .returning({ id: schema.frontMatterItems.id });

    const options = {
      search: "feedback conversation",
      replacement: "feedback talk",
      caseSensitive: false,
      wholeWord: false,
    };

    const without = await previewReplacement(projectId, ownerId, options);
    expect(without.matter).toHaveLength(0);

    const withMatter = await previewReplacement(projectId, ownerId, options, {
      includeFrontMatter: true,
    });
    expect(withMatter.matter).toHaveLength(1);
    expect(withMatter.matter[0].itemId).toBe(page.id);

    // Apply to the matter page only — the chapter, though it matches, was
    // not confirmed and must not change.
    const outcome = await applyReplacement(projectId, ownerId, options, [], {
      front: [page.id],
    });
    expect(outcome.kind).toBe("changed");
    if (outcome.kind !== "changed") return;
    expect(outcome.matterChanged).toBe(1);
    expect(outcome.chaptersChanged).toBe(0);

    const [item] = await db
      .select()
      .from(schema.frontMatterItems)
      .where(eq(schema.frontMatterItems.id, page.id));
    expect(item.content).toContain("feedback talk");

    const [chapter] = await db
      .select()
      .from(schema.manuscriptChapters)
      .where(
        and(
          eq(schema.manuscriptChapters.id, chapterId),
          eq(schema.manuscriptChapters.userId, ownerId),
        ),
      );
    expect(chapter.content).toBe(CHAPTER_HTML);
  });

  it("skips disabled matter pages in the preview", async () => {
    if (!db) return;
    await db.insert(schema.backMatterItems).values({
      manuscriptId,
      projectId,
      userId: ownerId,
      itemType: "author-bio",
      title: "About the Author",
      content: "<p>Writes about the feedback conversation.</p>",
      sortOrder: 0,
      isEnabled: false,
      includeInToc: false,
    });

    const preview = await previewReplacement(
      projectId,
      ownerId,
      {
        search: "feedback conversation",
        replacement: "feedback talk",
        caseSensitive: false,
        wholeWord: false,
      },
      { includeBackMatter: true },
    );
    // A disabled page is not in the book, so it is not in the search.
    expect(preview.matter).toHaveLength(0);
  });
});
