import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * The publishing service layer against real PostgreSQL: profile
 * creation and idempotency, ownership, format-aware checklist seeding,
 * and readiness derived from rows — never from a client.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));

const {
  ensurePublishingProfile,
  seedChecklistForFormats,
  derivePublishingState,
  checkPublishingEntry,
  findPublishingProfile,
} = await import("@/lib/publishing/publishing-service");
const { seedRequirementReferences } = await import(
  "@/lib/publishing/requirements/requirement-service"
);
const { calculatePublishingCompletion } = await import("@/lib/publishing/readiness");

describeIfDb("publishing against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;

  beforeAll(async () => {
    if (!db) return;
    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `pub_owner_${suffix}`, email: "pub-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `pub_intr_${suffix}`, email: "pub-intr@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;
    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Publish Test Book" })
      .returning({ id: schema.projects.id });
    projectId = project.id;
    await db
      .insert(schema.manuscripts)
      .values({ projectId, userId: ownerId, status: "drafting" });
  });

  afterAll(async () => {
    if (!db || !pool) return;
    await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool.end();
  });

  it("entry requires a successful export, not merely a manuscript", async () => {
    if (!db) return;
    const before = await checkPublishingEntry(projectId, ownerId);
    expect(before).toEqual({ eligible: false, hasManuscript: true, hasExport: false });

    const [manuscript] = await db
      .select({ id: schema.manuscripts.id })
      .from(schema.manuscripts)
      .where(eq(schema.manuscripts.projectId, projectId));
    await db.insert(schema.exportJobs).values({
      manuscriptId: manuscript.id,
      projectId,
      userId: ownerId,
      exportType: "pdf",
      exportMode: "final",
      status: "completed",
      fileName: "book.pdf",
      manuscriptChecksum: "abc",
    });
    const after = await checkPublishingEntry(projectId, ownerId);
    expect(after.eligible).toBe(true);
  });

  it("creates the profile idempotently with tasks, events, and seeds", async () => {
    if (!db) return;
    const first = await ensurePublishingProfile(projectId, ownerId);
    const second = await ensurePublishingProfile(projectId, ownerId);
    expect(first?.id).toBe(second?.id);

    const tasks = await db
      .select()
      .from(schema.authorCentralTasks)
      .where(eq(schema.authorCentralTasks.projectId, projectId));
    expect(tasks.length).toBe(12);

    const seeded = await seedRequirementReferences();
    expect(seeded).toBe(0); // already seeded by ensure — a re-run inserts nothing
  });

  it("refuses to create a profile for someone else's project", async () => {
    const profile = await ensurePublishingProfile(projectId, intruderId);
    expect(profile).toBeNull();
    expect(await findPublishingProfile(projectId, intruderId)).toBeNull();
  });

  it("seeds the checklist by format, additively", async () => {
    if (!db) return;
    const ebookCount = await seedChecklistForFormats(projectId, ownerId, ["ebook"]);
    expect(ebookCount).toBeGreaterThan(0);
    const items = await db
      .select()
      .from(schema.publishingChecklistItems)
      .where(eq(schema.publishingChecklistItems.projectId, projectId));
    expect(items.some((item) => item.checklistKey === "upload.page-breaks")).toBe(false);

    const added = await seedChecklistForFormats(projectId, ownerId, ["ebook", "paperback"]);
    expect(added).toBeGreaterThan(0);
    const after = await db
      .select()
      .from(schema.publishingChecklistItems)
      .where(eq(schema.publishingChecklistItems.projectId, projectId));
    expect(after.some((item) => item.checklistKey === "upload.page-breaks")).toBe(true);
    // Re-seeding duplicates nothing.
    expect(await seedChecklistForFormats(projectId, ownerId, ["ebook", "paperback"])).toBe(0);
  });

  it("derives readiness from rows and a skipped required item never counts", async () => {
    if (!db) return;
    await db
      .update(schema.publishingProfiles)
      .set({ formats: ["ebook"] })
      .where(eq(schema.publishingProfiles.projectId, projectId));

    const before = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(before.state.formatSelected).toBe(true);
    expect(before.state.checklistComplete).toBe(false);

    // Complete every required item except one, which is skipped.
    const items = await db
      .select()
      .from(schema.publishingChecklistItems)
      .where(
        and(
          eq(schema.publishingChecklistItems.projectId, projectId),
          eq(schema.publishingChecklistItems.requiredLevel, "required"),
        ),
      );
    for (const [index, item] of items.entries()) {
      await db
        .update(schema.publishingChecklistItems)
        .set({ status: index === 0 ? "skipped" : "completed" })
        .where(eq(schema.publishingChecklistItems.id, item.id));
    }
    const skippedState = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(skippedState.state.checklistComplete).toBe(false);

    await db
      .update(schema.publishingChecklistItems)
      .set({ status: "completed" })
      .where(eq(schema.publishingChecklistItems.id, items[0].id));
    const doneState = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(doneState.state.checklistComplete).toBe(true);
  });

  it("readiness is invisible to another user", async () => {
    const derived = await derivePublishingState(projectId, intruderId, { withIssues: false });
    expect(derived.profile).toBeNull();
    expect(calculatePublishingCompletion(derived.state)).toBe(0);
  });
});
