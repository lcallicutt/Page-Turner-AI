import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * The AI review runtime against real PostgreSQL, with the mock provider.
 *
 * The property under test is the one that makes a batched review
 * trustworthy: **a run must never claim coverage it did not have.** A
 * review that quietly dropped four chapters and reported "completed"
 * would be worse than no review at all, because the author would stop
 * looking at those chapters.
 *
 * Everything else here follows from that: the scope is recorded from what
 * was sent rather than what the model said it read, a failed batch
 * downgrades the run to `partial` and narrows its scope, and findings
 * that quote text not in the manuscript never reach the database.
 *
 * Skipped unless TEST_DATABASE_URL points at a disposable database.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));

process.env.AI_PROVIDER = "mock";
process.env.ANTHROPIC_API_KEY = "";

const { runManuscriptReview } = await import("@/lib/manuscript/review-service");
const { listReviewRuns, listFindings } = await import("@/lib/manuscript/findings-service");

const CHAPTER_BODY =
  "<p>Feedback is the conversation most new managers avoid until it becomes a crisis.</p>" +
  "<p>This chapter gives you the exact words to open it.</p>";

describeIfDb("AI manuscript review against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;
  let manuscriptId: string;

  beforeAll(async () => {
    if (!db) return;
    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `rev_owner_${suffix}`, email: "rev-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `rev_intruder_${suffix}`, email: "rev-intruder@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Review Test Book" })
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
      .delete(schema.manuscriptReviewRuns)
      .where(eq(schema.manuscriptReviewRuns.manuscriptId, manuscriptId));
    await db
      .delete(schema.aiGenerations)
      .where(eq(schema.aiGenerations.projectId, projectId));
    await db
      .delete(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId));

    await db.insert(schema.manuscriptChapters).values([
      {
        manuscriptId,
        projectId,
        userId: ownerId,
        chapterNumber: 1,
        sortOrder: 0,
        title: "The conversation you are avoiding",
        content: CHAPTER_BODY,
        wordCount: 26,
        status: "drafted",
      },
      {
        manuscriptId,
        projectId,
        userId: ownerId,
        chapterNumber: 2,
        sortOrder: 1,
        title: "Saying it out loud",
        content: CHAPTER_BODY,
        wordCount: 26,
        status: "drafted",
      },
    ]);
  });

  afterAll(async () => {
    if (!db || !pool) return;
    await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool.end();
  });

  it("records the chapters it actually sent, not the ones the model named", async () => {
    if (!db) return;
    const outcome = await runManuscriptReview({
      projectId,
      userId: ownerId,
      reviewType: "developmental",
    });

    expect(outcome.kind).toBe("reviewed");
    if (outcome.kind !== "reviewed") return;
    expect(outcome.chaptersCovered).toBe(2);
    expect(outcome.totalChapters).toBe(2);

    const [run] = await listReviewRuns(manuscriptId, ownerId, 1);
    const chapters = await db
      .select({ id: schema.manuscriptChapters.id })
      .from(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId));

    // Real chapter ids from this manuscript — a scope of ids the model
    // invented could not satisfy this.
    expect(run.chapterScope?.length).toBe(2);
    for (const id of run.chapterScope ?? []) {
      expect(chapters.some((chapter) => chapter.id === id)).toBe(true);
    }
  });

  it("stores findings as advice, never as edits to the manuscript", async () => {
    if (!db) return;
    await runManuscriptReview({ projectId, userId: ownerId, reviewType: "developmental" });

    const findings = await listFindings(manuscriptId, ownerId);
    expect(findings.length).toBeGreaterThan(0);
    for (const finding of findings) {
      expect(finding.detectionMethod).toBe("ai");
      expect(finding.status).toBe("open");
    }

    const chapters = await db
      .select({ content: schema.manuscriptChapters.content })
      .from(schema.manuscriptChapters)
      .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId));
    // Not one character of the book changed.
    for (const chapter of chapters) {
      expect(chapter.content).toBe(CHAPTER_BODY);
    }
  });

  it("never lets a model assign a blocking severity", async () => {
    await runManuscriptReview({ projectId, userId: ownerId, reviewType: "developmental" });
    const findings = await listFindings(manuscriptId, ownerId);
    // Only deterministic checks can stop an export. A model's opinion,
    // however confident, must not lock an author out of their own book.
    expect(findings.every((finding) => finding.severity !== "blocking")).toBe(true);
  });

  it("marks a finding that depends on the author's facts as theirs to judge", async () => {
    await runManuscriptReview({ projectId, userId: ownerId, reviewType: "developmental" });
    const findings = await listFindings(manuscriptId, ownerId);
    const claim = findings.find((finding) => finding.findingType === "unsupported-claim");
    expect(claim?.requiresAuthorJudgment).toBe(1);
  });

  it("scopes a review to the chapters the author chose", async () => {
    if (!db) return;
    const [first] = await db
      .select({ id: schema.manuscriptChapters.id })
      .from(schema.manuscriptChapters)
      .where(
        and(
          eq(schema.manuscriptChapters.manuscriptId, manuscriptId),
          eq(schema.manuscriptChapters.chapterNumber, 1),
        ),
      )
      .limit(1);

    const outcome = await runManuscriptReview({
      projectId,
      userId: ownerId,
      reviewType: "clarity",
      chapterIds: [first.id],
    });

    expect(outcome.kind).toBe("reviewed");
    if (outcome.kind !== "reviewed") return;
    expect(outcome.chaptersCovered).toBe(1);
    // The book still has two chapters, and the run says so rather than
    // implying it read the whole thing.
    expect(outcome.totalChapters).toBe(2);

    // And the stored scope agrees. Checking only the returned figure would
    // miss a run that reported one chapter while recording two.
    const [run] = await listReviewRuns(manuscriptId, ownerId, 1);
    expect(run.chapterScope).toEqual([first.id]);
  });

  it("ignores a chapter id that is not part of this manuscript", async () => {
    const outcome = await runManuscriptReview({
      projectId,
      userId: ownerId,
      reviewType: "clarity",
      chapterIds: ["44444444-4444-4444-8444-444444444444"],
    });
    // Selects nothing rather than falling back to the whole book.
    expect(outcome.kind).toBe("no-content");
  });

  it("refuses to review someone else's manuscript", async () => {
    const outcome = await runManuscriptReview({
      projectId,
      userId: intruderId,
      reviewType: "developmental",
    });
    // Indistinguishable from a project that does not exist.
    expect(outcome.kind).toBe("not-found");
  });

  it("says there is nothing to review rather than reviewing empty chapters", async () => {
    if (!db) return;
    await db
      .update(schema.manuscriptChapters)
      .set({ content: "", wordCount: 0 })
      .where(eq(schema.manuscriptChapters.manuscriptId, manuscriptId));

    const outcome = await runManuscriptReview({
      projectId,
      userId: ownerId,
      reviewType: "developmental",
    });
    expect(outcome.kind).toBe("no-content");
  });

  it("records the run against the manuscript so the author can see what ran", async () => {
    await runManuscriptReview({ projectId, userId: ownerId, reviewType: "tone" });
    const runs = await listReviewRuns(manuscriptId, ownerId, 5);
    expect(runs[0].reviewType).toBe("tone");
    expect(runs[0].status).toBe("completed");
    expect(runs[0].promptVersion).toBe("review-tone-v1");
    expect(runs[0].provider).toBe("mock");
  });

  it("charges the run to the author's AI allowance through the usual gateway", async () => {
    if (!db) return;
    await runManuscriptReview({ projectId, userId: ownerId, reviewType: "developmental" });

    const generations = await db
      .select()
      .from(schema.aiGenerations)
      .where(eq(schema.aiGenerations.projectId, projectId));

    expect(generations.length).toBeGreaterThan(0);
    expect(generations.every((row) => row.kind === "manuscript-review")).toBe(true);
    // Finalized, not left pending — a pending row would lock every later
    // review of this book behind the duplicate-request index.
    expect(generations.every((row) => row.status === "succeeded")).toBe(true);
  });

  it("does not leave findings behind when the review is scoped narrowly", async () => {
    if (!db) return;
    const [second] = await db
      .select({ id: schema.manuscriptChapters.id })
      .from(schema.manuscriptChapters)
      .where(
        and(
          eq(schema.manuscriptChapters.manuscriptId, manuscriptId),
          eq(schema.manuscriptChapters.chapterNumber, 2),
        ),
      )
      .limit(1);

    await runManuscriptReview({
      projectId,
      userId: ownerId,
      reviewType: "clarity",
      chapterIds: [second.id],
    });

    const findings = await listFindings(manuscriptId, ownerId);
    // Every stored finding either names a chapter in this manuscript or
    // is manuscript-wide. None points at a chapter that was not read.
    for (const finding of findings) {
      if (finding.chapterId !== null) {
        expect(finding.chapterId).toBe(second.id);
      }
    }
  });
});
