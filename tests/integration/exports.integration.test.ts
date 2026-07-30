import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import * as schema from "@/db/schema";

/**
 * Phase 5 export pipeline against a real PostgreSQL database.
 *
 * What is proved here rather than reasoned about: that a completed export
 * always has a file behind it, that a failed one never leaves a broken
 * download, that regenerating preserves the previous file, that deleting
 * a file never touches the manuscript, and that none of it can be reached
 * across an ownership boundary.
 *
 * Skipped unless TEST_DATABASE_URL points at a disposable database with
 * the migrations applied. See docs/testing.md.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));

const {
  deleteExport,
  findOwnedExport,
  isExportStale,
  listExportValidations,
  listExports,
  readExportFile,
  runExport,
} = await import("@/lib/exports/export-service");
const { LocalExportStorage, setExportStorageForTesting } =
  await import("@/lib/exports/storage");

describeIfDb("Phase 5 export pipeline against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;
  let manuscriptId: string;
  let chapterIds: string[] = [];
  let storageDir: string;

  beforeAll(async () => {
    if (!db) return;

    storageDir = await mkdtemp(join(tmpdir(), "pt-export-test-"));
    setExportStorageForTesting(new LocalExportStorage(storageDir));

    const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: `exp_owner_${suffix}`, email: "exp-owner@example.test" })
      .returning({ id: schema.users.id });
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: `exp_intruder_${suffix}`, email: "exp-intruder@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    intruderId = intruder.id;

    const [project] = await db
      .insert(schema.projects)
      .values({
        userId: ownerId,
        title: "Working Title",
        selectedTitle: "The Manager's First 90 Days",
        selectedSubtitle: "A Practical Guide",
        outlineStatus: "approved",
      })
      .returning({ id: schema.projects.id });
    projectId = project.id;

    const [manuscript] = await db
      .insert(schema.manuscripts)
      .values({ projectId, userId: ownerId, status: "drafting", targetWordCount: 20000 })
      .returning({ id: schema.manuscripts.id });
    manuscriptId = manuscript.id;

    const body =
      "<h2>Why This Matters</h2><p>Opening with <strong>bold</strong> and <em>italic</em>.</p>" +
      "<blockquote>A quotation worth keeping.</blockquote><ul><li>One</li><li>Two</li></ul>" +
      `<p>${"Substantial prose for pagination. ".repeat(40)}</p>`;

    const created = await db
      .insert(schema.manuscriptChapters)
      .values([
        {
          manuscriptId,
          projectId,
          userId: ownerId,
          chapterNumber: 1,
          sortOrder: 0,
          title: "Getting Started",
          content: body,
          wordCount: 250,
          currentVersion: 1,
          status: "drafted",
        },
        {
          manuscriptId,
          projectId,
          userId: ownerId,
          chapterNumber: 2,
          sortOrder: 1,
          title: "Going Deeper",
          content: body,
          wordCount: 250,
          currentVersion: 1,
          status: "drafted",
        },
      ])
      .returning({ id: schema.manuscriptChapters.id });
    chapterIds = created.map((c) => c.id);

    await db.insert(schema.frontMatterItems).values({
      manuscriptId,
      projectId,
      userId: ownerId,
      itemType: "copyright",
      title: "Copyright",
      content: "<p>Copyright 2026 A. Author.</p>",
      sortOrder: 0,
      isEnabled: true,
      includeInToc: false,
    });
    await db.insert(schema.backMatterItems).values({
      manuscriptId,
      projectId,
      userId: ownerId,
      itemType: "author-bio",
      title: "About the Author",
      content: "<p>A. Author writes about management.</p>",
      sortOrder: 0,
      isEnabled: true,
      includeInToc: true,
    });
  });

  afterAll(async () => {
    if (!db) return;
    setExportStorageForTesting(null);
    await rm(storageDir, { recursive: true, force: true });
    await db.delete(schema.projects).where(eq(schema.projects.userId, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool?.end();
  });

  // -------------------------------------------------------------------
  // Happy path
  // -------------------------------------------------------------------

  describe("draft export", () => {
    it("produces a DOCX, stores it, and records the job", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      expect(outcome.kind).toBe("completed");
      if (outcome.kind !== "completed") return;

      expect(outcome.size).toBeGreaterThan(1000);
      // No database id leaks into something the author will email around.
      expect(outcome.fileName).toMatch(
        /^the-managers-first-90-days-draft-\d{4}-\d{2}-\d{2}\.docx$/,
      );

      const job = await findOwnedExport(outcome.exportId, ownerId);
      expect(job?.status).toBe("completed");
      expect(job?.checksum).toHaveLength(64);
      expect(job?.manuscriptChecksum).toBeTruthy();
      // A completed row always has a file behind it.
      expect(job?.fileReference).toBeTruthy();
    });

    it("stores a file the author can actually open", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");

      const file = await readExportFile(outcome.exportId, ownerId);
      expect(file).not.toBeNull();
      expect(file!.bytes.subarray(0, 2).toString("latin1")).toBe("PK");

      const zip = await JSZip.loadAsync(file!.bytes);
      const xml = await zip.files["word/document.xml"].async("string");
      expect(xml).toContain("Getting Started");
      expect(xml).toContain("About the Author");
    });

    it("produces a valid PDF", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "pdf",
        mode: "draft",
      });
      expect(outcome.kind).toBe("completed");
      if (outcome.kind !== "completed") return;

      const file = await readExportFile(outcome.exportId, ownerId);
      expect(file!.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
      expect(file!.bytes.subarray(-1024).toString("latin1")).toContain("%%EOF");
    });

    it("records every validation check, passing ones included", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");

      const checks = await listExportValidations(outcome.exportId, ownerId);
      expect(checks.length).toBeGreaterThan(5);
      // A report listing only problems cannot answer "was this checked?".
      expect(checks.some((c) => c.passed)).toBe(true);
      expect(checks.some((c) => c.phase === "pre")).toBe(true);
      expect(checks.some((c) => c.phase === "post")).toBe(true);
    });

    it("reuses the snapshot when the manuscript has not changed", async () => {
      await runExport({ projectId, userId: ownerId, type: "docx", mode: "draft" });
      await runExport({ projectId, userId: ownerId, type: "pdf", mode: "draft" });

      const snapshots = await db!
        .select()
        .from(schema.manuscriptDocuments)
        .where(eq(schema.manuscriptDocuments.manuscriptId, manuscriptId));
      const checksums = new Set(snapshots.map((s) => s.checksum));
      // Two formats of the same state point at one snapshot, not two
      // copies of the book.
      expect(checksums.size).toBe(1);
    });
  });

  // -------------------------------------------------------------------
  // Blocking
  // -------------------------------------------------------------------

  describe("blocking rules", () => {
    it("blocks a final export while a blocking finding is open", async () => {
      const [finding] = await db!
        .insert(schema.manuscriptFindings)
        .values({
          manuscriptId,
          projectId,
          userId: ownerId,
          findingType: "unresolved-placeholder",
          severity: "blocking",
          title: "Unresolved placeholder",
          description: "[AUTHOR: add your story] is still in chapter 1.",
          detectionMethod: "deterministic",
          status: "open",
        })
        .returning({ id: schema.manuscriptFindings.id });

      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "final",
      });
      expect(outcome.kind).toBe("blocked");
      if (outcome.kind === "blocked") {
        expect(outcome.checks.some((c) => c.validationType === "blocking-finding")).toBe(true);
      }

      // A draft still goes through — reading a work in progress is fine.
      const draft = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      expect(draft.kind).toBe("completed");

      await db!
        .delete(schema.manuscriptFindings)
        .where(eq(schema.manuscriptFindings.id, finding.id));
    });

    it("allows a final export once the blocking finding is resolved", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "final",
      });
      expect(outcome.kind).toBe("completed");
      if (outcome.kind !== "completed") return;
      // A final export is not labelled a draft in its filename.
      expect(outcome.fileName).not.toContain("draft");
    });

    it("blocks any export when every chapter is empty", async () => {
      const [emptyProject] = await db!
        .insert(schema.projects)
        .values({ userId: ownerId, title: "Empty Book" })
        .returning({ id: schema.projects.id });
      const [emptyManuscript] = await db!
        .insert(schema.manuscripts)
        .values({ projectId: emptyProject.id, userId: ownerId, status: "drafting" })
        .returning({ id: schema.manuscripts.id });
      await db!.insert(schema.manuscriptChapters).values({
        manuscriptId: emptyManuscript.id,
        projectId: emptyProject.id,
        userId: ownerId,
        chapterNumber: 1,
        sortOrder: 0,
        title: "Nothing Here",
      });

      const outcome = await runExport({
        projectId: emptyProject.id,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      expect(outcome.kind).toBe("blocked");

      // A blocked export leaves a failed row, never a broken download.
      if (outcome.kind === "blocked") {
        const job = await findOwnedExport(outcome.exportId, ownerId);
        expect(job?.status).toBe("failed");
        expect(job?.fileReference).toBeNull();
      }
    });
  });

  // -------------------------------------------------------------------
  // History and staleness
  // -------------------------------------------------------------------

  describe("history", () => {
    it("keeps the previous export when a new one is generated", async () => {
      const first = await runExport({ projectId, userId: ownerId, type: "pdf", mode: "draft" });
      if (first.kind !== "completed") throw new Error("expected completion");

      // The author edits, then re-exports.
      await db!
        .update(schema.manuscriptChapters)
        .set({ content: "<p>Rewritten opening.</p>", currentVersion: 2, wordCount: 2 })
        .where(eq(schema.manuscriptChapters.id, chapterIds[0]));

      const second = await runExport({
        projectId,
        userId: ownerId,
        type: "pdf",
        mode: "draft",
      });
      if (second.kind !== "completed") throw new Error("expected completion");
      expect(second.exportId).not.toBe(first.exportId);

      // The file a proofreader read last week is still downloadable.
      const older = await readExportFile(first.exportId, ownerId);
      expect(older).not.toBeNull();
      expect(older!.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    });

    it("reports that an export predates the current manuscript", async () => {
      const jobs = await listExports(projectId, ownerId);
      const completed = jobs.filter((j) => j.status === "completed");
      const newest = completed[0];
      const oldest = completed[completed.length - 1];

      expect(await isExportStale(newest, projectId, ownerId)).toBe(false);
      expect(await isExportStale(oldest, projectId, ownerId)).toBe(true);
    });

    it("lists exports newest first and never includes file bytes", async () => {
      const jobs = await listExports(projectId, ownerId);
      expect(jobs.length).toBeGreaterThan(1);
      for (let i = 1; i < jobs.length; i += 1) {
        expect(jobs[i - 1].createdAt.getTime()).toBeGreaterThanOrEqual(
          jobs[i].createdAt.getTime(),
        );
      }
      expect(Object.keys(jobs[0])).not.toContain("bytes");
    });
  });

  // -------------------------------------------------------------------
  // Deletion
  // -------------------------------------------------------------------

  describe("deletion", () => {
    it("removes the file, keeps the audit row, and leaves the manuscript alone", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");

      const before = await db!
        .select()
        .from(schema.manuscriptChapters)
        .where(eq(schema.manuscriptChapters.projectId, projectId));

      expect(await deleteExport(outcome.exportId, ownerId)).toBe("deleted");

      const job = await findOwnedExport(outcome.exportId, ownerId);
      expect(job).not.toBeNull();
      expect(job!.status).toBe("deleted");
      expect(job!.fileDeleted).toBe(true);
      // The download is gone.
      expect(await readExportFile(outcome.exportId, ownerId)).toBeNull();

      // Deleting a file is not deleting a book.
      const after = await db!
        .select()
        .from(schema.manuscriptChapters)
        .where(eq(schema.manuscriptChapters.projectId, projectId));
      expect(after).toHaveLength(before.length);
    });

    it("cannot be deleted by a non-owner", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");

      expect(await deleteExport(outcome.exportId, intruderId)).toBe("not-found");
      // Still downloadable by its owner.
      expect(await readExportFile(outcome.exportId, ownerId)).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------
  // Ownership
  // -------------------------------------------------------------------

  describe("ownership", () => {
    it("refuses to export another author's project", async () => {
      const outcome = await runExport({
        projectId,
        userId: intruderId,
        type: "docx",
        mode: "draft",
      });
      expect(outcome.kind).toBe("not-found");
    });

    it("gives a non-owner the same not-found as a missing export", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");

      expect(await findOwnedExport(outcome.exportId, intruderId)).toBeNull();
      expect(
        await findOwnedExport("00000000-0000-4000-8000-000000000000", intruderId),
      ).toBeNull();
    });

    it("refuses to hand a file to a non-owner", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");
      // The ownership check lives in the service, so no route can skip it.
      expect(await readExportFile(outcome.exportId, intruderId)).toBeNull();
    });

    it("shows a non-owner no history at all", async () => {
      expect(await listExports(projectId, intruderId)).toEqual([]);
    });

    it("shows a non-owner no validation report", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");
      expect(await listExportValidations(outcome.exportId, intruderId)).toEqual([]);
    });
  });

  // -------------------------------------------------------------------
  // Integrity
  // -------------------------------------------------------------------

  describe("integrity", () => {
    it("refuses to serve a file whose bytes no longer match its checksum", async () => {
      const outcome = await runExport({
        projectId,
        userId: ownerId,
        type: "docx",
        mode: "draft",
      });
      if (outcome.kind !== "completed") throw new Error("expected completion");

      // Corrupt the stored checksum to simulate the file changing beneath us.
      await db!
        .update(schema.exportJobs)
        .set({ checksum: "0".repeat(64) })
        .where(
          and(
            eq(schema.exportJobs.id, outcome.exportId),
            eq(schema.exportJobs.userId, ownerId),
          ),
        );

      // A file that changed is not one to hand back as the author's book.
      expect(await readExportFile(outcome.exportId, ownerId)).toBeNull();
    });
  });
});
