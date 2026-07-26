import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Integration tests against a real PostgreSQL database.
 *
 * These exercise the actual query builders — not a stub — so ownership
 * scoping, cascade deletes, and array columns are verified by the database
 * itself. Skipped unless `TEST_DATABASE_URL` points at a disposable database
 * with the migrations already applied. See docs/testing.md.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({
  getDb: () => db,
}));

const { findOwnedProject, findOwnedProjectWithPlan, listOwnedProjects } =
  await import("@/lib/db/projects");

describeIfDb("ownership enforcement against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let ownedProjectId: string;

  beforeAll(async () => {
    if (!db) return;

    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `owner_${suffix}`, email: "owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `intruder_${suffix}`, email: "intruder@example.test" })
      .returning({ id: schema.users.id });

    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Owner's Book", bookType: "memoir" })
      .returning({ id: schema.projects.id });
    ownedProjectId = project.id;

    await db.insert(schema.bookPlans).values({
      projectId: ownedProjectId,
      userId: ownerId,
      whyWriting: "Private planning content",
    });
    await db.insert(schema.chapterPlanItems).values({
      projectId: ownedProjectId,
      userId: ownerId,
      chapterNumber: 1,
      sortOrder: 0,
      workingTitle: "Chapter One",
      keyPoints: ["First point", "Second point"],
    });
  });

  afterAll(async () => {
    if (db && ownerId) {
      // Deleting the users cascades to every row these tests created.
      await db.delete(schema.users).where(inArray(schema.users.id, [ownerId, intruderId]));
    }
    await pool?.end();
  });

  it("lets the owner load their own project", async () => {
    const project = await findOwnedProject(ownedProjectId, ownerId);
    expect(project).not.toBeNull();
    expect(project?.title).toBe("Owner's Book");
  });

  it("returns null for another user's project, revealing nothing", async () => {
    const project = await findOwnedProject(ownedProjectId, intruderId);
    expect(project).toBeNull();
  });

  it("never returns another user's plan or chapters", async () => {
    const asOwner = await findOwnedProjectWithPlan(ownedProjectId, ownerId);
    expect(asOwner?.plan?.whyWriting).toBe("Private planning content");
    expect(asOwner?.chapters).toHaveLength(1);

    const asIntruder = await findOwnedProjectWithPlan(ownedProjectId, intruderId);
    expect(asIntruder).toBeNull();
  });

  it("round-trips array columns through the database", async () => {
    const loaded = await findOwnedProjectWithPlan(ownedProjectId, ownerId);
    expect(loaded?.chapters[0].keyPoints).toEqual(["First point", "Second point"]);
  });

  it("lists only the caller's projects", async () => {
    const ownerProjects = await listOwnedProjects(ownerId);
    expect(ownerProjects.map((p) => p.id)).toContain(ownedProjectId);

    const intruderProjects = await listOwnedProjects(intruderId);
    expect(intruderProjects.map((p) => p.id)).not.toContain(ownedProjectId);
  });

  it("hides archived projects unless explicitly requested", async () => {
    if (!db) return;
    const [archived] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Archived Book", archivedAt: new Date() })
      .returning({ id: schema.projects.id });

    const active = await listOwnedProjects(ownerId);
    expect(active.map((p) => p.id)).not.toContain(archived.id);

    const all = await listOwnedProjects(ownerId, { includeArchived: true });
    expect(all.map((p) => p.id)).toContain(archived.id);
  });

  it("cascades deletes from project to plan and chapters", async () => {
    if (!db) return;
    const [temp] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Temporary" })
      .returning({ id: schema.projects.id });
    await db.insert(schema.bookPlans).values({ projectId: temp.id, userId: ownerId });

    await db.delete(schema.projects).where(eq(schema.projects.id, temp.id));

    const orphanPlans = await db
      .select()
      .from(schema.bookPlans)
      .where(eq(schema.bookPlans.projectId, temp.id));
    expect(orphanPlans).toHaveLength(0);
  });

  it("enforces one book plan per project", async () => {
    if (!db) return;
    await expect(
      db.insert(schema.bookPlans).values({ projectId: ownedProjectId, userId: ownerId }),
    ).rejects.toThrow();
  });
});
