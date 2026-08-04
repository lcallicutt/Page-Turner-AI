import { describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import { vi } from "vitest";
import * as schema from "@/db/schema";

/**
 * Regression coverage for a focused Bugbot remediation round on Phase 6
 * publishing readiness:
 *
 * 1. Checklist completion only counts items applicable to the profile's
 *    currently selected formats (deselecting a format must not leave its
 *    historical required items blocking completion forever).
 * 2. Hardcover — future support — never creates an ISBN requirement
 *    nothing can satisfy.
 * 3. `readyForUpload` reflects open blocking manuscript findings on every
 *    call path, including the frequent progress-sync path that skips the
 *    expensive warning computation.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));

const { ensurePublishingProfile, seedChecklistForFormats, derivePublishingState } =
  await import("@/lib/publishing/publishing-service");

async function makeProject(title: string) {
  if (!db) throw new Error("no db");
  const suffix = `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}_${Math.random().toString(36).slice(2, 8)}`;
  const [owner] = await db
    .insert(schema.users)
    .values({ clerkUserId: `pub_rem_${suffix}`, email: `pub-rem-${suffix}@example.test` })
    .returning({ id: schema.users.id });
  const [project] = await db
    .insert(schema.projects)
    .values({ userId: owner.id, title })
    .returning({ id: schema.projects.id });
  await ensurePublishingProfile(project.id, owner.id);
  return { ownerId: owner.id, projectId: project.id };
}

async function cleanupProject(projectId: string, ownerId: string) {
  if (!db) return;
  await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
  await db.delete(schema.users).where(eq(schema.users.id, ownerId));
}

async function setFormats(projectId: string, userId: string, formats: string[]) {
  if (!db) return;
  await db
    .update(schema.publishingProfiles)
    .set({ formats: formats as never })
    .where(
      and(
        eq(schema.publishingProfiles.projectId, projectId),
        eq(schema.publishingProfiles.userId, userId),
      ),
    );
  await seedChecklistForFormats(projectId, userId, formats as never);
}

async function completeRequiredItems(
  projectId: string,
  userId: string,
  formats: string[],
  exceptKeys: string[] = [],
) {
  if (!db) return;
  const items = await db
    .select()
    .from(schema.publishingChecklistItems)
    .where(
      and(
        eq(schema.publishingChecklistItems.projectId, projectId),
        eq(schema.publishingChecklistItems.userId, userId),
        eq(schema.publishingChecklistItems.requiredLevel, "required"),
      ),
    );
  const applicable = items.filter(
    (item) => item.format === "all" || formats.includes(item.format),
  );
  for (const item of applicable) {
    if (exceptKeys.includes(item.checklistKey)) continue;
    await db
      .update(schema.publishingChecklistItems)
      .set({ status: "completed" })
      .where(eq(schema.publishingChecklistItems.id, item.id));
  }
}

describeIfDb("checklist completion is scoped to the selected formats", () => {
  it("ebook-only: completing every applicable required item is enough", async () => {
    if (!db) return;
    const { ownerId, projectId } = await makeProject("Checklist Ebook Only");
    await setFormats(projectId, ownerId, ["ebook"]);
    await completeRequiredItems(projectId, ownerId, ["ebook"]);
    const derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(true);
    await cleanupProject(projectId, ownerId);
  });

  it("paperback-only: completing every applicable required item is enough", async () => {
    if (!db) return;
    const { ownerId, projectId } = await makeProject("Checklist Paperback Only");
    await setFormats(projectId, ownerId, ["paperback"]);
    await completeRequiredItems(projectId, ownerId, ["paperback"]);
    const derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(true);
    await cleanupProject(projectId, ownerId);
  });

  it("both formats: every applicable required item across both must complete", async () => {
    if (!db) return;
    const { ownerId, projectId } = await makeProject("Checklist Both Formats");
    await setFormats(projectId, ownerId, ["ebook", "paperback"]);

    // Leaving one paperback-required item incomplete blocks completion
    // while paperback is still selected.
    await completeRequiredItems(
      projectId,
      ownerId,
      ["ebook", "paperback"],
      ["upload.page-breaks"],
    );
    let derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(false);

    await completeRequiredItems(projectId, ownerId, ["ebook", "paperback"]);
    derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(true);
    await cleanupProject(projectId, ownerId);
  });

  it("select-both-then-deselect-paperback: an incomplete paperback item stops blocking once paperback is deselected, and blocks again if paperback is reselected", async () => {
    if (!db) return;
    const { ownerId, projectId } = await makeProject("Checklist Deselect Paperback");
    await setFormats(projectId, ownerId, ["ebook", "paperback"]);
    // Every applicable required item is completed except one paperback-only
    // item — the exact shape of the historical-data bug.
    await completeRequiredItems(
      projectId,
      ownerId,
      ["ebook", "paperback"],
      ["upload.page-breaks"],
    );

    let derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(false);

    // Deselecting paperback must stop the paperback-only item from
    // blocking completion — the additive seeder never deletes it, but it
    // must no longer count.
    await setFormats(projectId, ownerId, ["ebook"]);
    derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(true);

    // Re-selecting paperback must make the still-incomplete item
    // applicable again.
    await setFormats(projectId, ownerId, ["ebook", "paperback"]);
    derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(false);

    await cleanupProject(projectId, ownerId);
  });

  it("reselect-paperback: a completed paperback item survives a deselect/reselect round trip untouched", async () => {
    if (!db) return;
    const { ownerId, projectId } = await makeProject("Checklist Reselect Paperback");
    await setFormats(projectId, ownerId, ["ebook", "paperback"]);
    await completeRequiredItems(projectId, ownerId, ["ebook", "paperback"]);

    let derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(true);

    await setFormats(projectId, ownerId, ["ebook"]);
    derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.checklistComplete).toBe(true);

    await setFormats(projectId, ownerId, ["ebook", "paperback"]);
    derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    // The paperback item's earlier completion was never deleted or reset —
    // it is simply applicable again, and still completed.
    expect(derived.state.checklistComplete).toBe(true);
    const pageBreaks = await db
      .select()
      .from(schema.publishingChecklistItems)
      .where(
        and(
          eq(schema.publishingChecklistItems.projectId, projectId),
          eq(schema.publishingChecklistItems.checklistKey, "upload.page-breaks"),
        ),
      );
    expect(pageBreaks).toHaveLength(1);
    expect(pageBreaks[0].status).toBe("completed");

    await cleanupProject(projectId, ownerId);
  });
});

describeIfDb("hardcover is future support and never blocks ISBN readiness", () => {
  it("a hardcover-only selection is ISBN-decided with no decision recorded", async () => {
    if (!db) return;
    const { ownerId, projectId } = await makeProject("Hardcover Only");
    await setFormats(projectId, ownerId, ["hardcover"]);
    const derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.isbnDecided).toBe(true);
    await cleanupProject(projectId, ownerId);
  });

  it("paperback+hardcover still requires a real paperback ISBN decision", async () => {
    if (!db) return;
    const { ownerId, projectId } = await makeProject("Hardcover Plus Paperback");
    await setFormats(projectId, ownerId, ["paperback", "hardcover"]);
    let derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.isbnDecided).toBe(false);

    await db.insert(schema.isbnDecisions).values({
      projectId,
      userId: ownerId,
      format: "paperback",
      isbnOption: "own_isbn",
      status: "decided",
    });
    derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.isbnDecided).toBe(true);
    await cleanupProject(projectId, ownerId);
  });
});

describeIfDb("readyForUpload always reflects open blocking manuscript findings", () => {
  async function prepareReadyProject(title: string) {
    if (!db) throw new Error("no db");
    const { ownerId, projectId } = await makeProject(title);
    await setFormats(projectId, ownerId, ["ebook"]);

    const [manuscript] = await db
      .insert(schema.manuscripts)
      .values({ projectId, userId: ownerId, status: "drafting" })
      .returning({ id: schema.manuscripts.id });

    await db.insert(schema.bookMetadata).values({
      projectId,
      userId: ownerId,
      language: "English",
      bookTitle: "A Ready Book",
      authorName: "A. Author",
    });
    await db.insert(schema.bookDescriptions).values({
      projectId,
      userId: ownerId,
      versionNumber: 1,
      descriptionType: "ebook",
      content: "<p>Approved.</p>",
      plainTextContent: "Approved.",
      status: "approved",
      isCurrent: 1,
    });
    const [job] = await db
      .insert(schema.exportJobs)
      .values({
        manuscriptId: manuscript.id,
        projectId,
        userId: ownerId,
        exportType: "docx",
        exportMode: "final",
        status: "completed",
        fileName: "book.epub",
      })
      .returning({ id: schema.exportJobs.id });
    await db
      .update(schema.publishingProfiles)
      .set({
        selectedExportId: job.id,
        manuscriptVerifiedAt: new Date(),
        coverVerifiedAt: new Date(),
      })
      .where(
        and(
          eq(schema.publishingProfiles.projectId, projectId),
          eq(schema.publishingProfiles.userId, ownerId),
        ),
      );

    return { ownerId, projectId, manuscriptId: manuscript.id };
  }

  it("is true with everything satisfied and no open findings", async () => {
    if (!db) return;
    const { ownerId, projectId } = await prepareReadyProject("Ready No Findings");
    const derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.state.formatSelected).toBe(true);
    expect(derived.state.finalExportSelected).toBe(true);
    expect(derived.state.metadataComplete).toBe(true);
    expect(derived.state.descriptionApproved).toBe(true);
    expect(derived.state.filesVerified).toBe(true);
    expect(derived.blockingFindingsCount).toBe(0);
    expect(derived.readyForUpload).toBe(true);
    await cleanupProject(projectId, ownerId);
  });

  it("an open blocking finding makes readyForUpload false on every call path, and resolving it restores eligibility", async () => {
    if (!db) return;
    const { ownerId, projectId, manuscriptId } =
      await prepareReadyProject("Ready Then Blocked");

    const withIssuesFalse = await derivePublishingState(projectId, ownerId, {
      withIssues: false,
    });
    expect(withIssuesFalse.readyForUpload).toBe(true);

    const [finding] = await db
      .insert(schema.manuscriptFindings)
      .values({
        manuscriptId,
        projectId,
        userId: ownerId,
        findingType: "malformed-content",
        severity: "blocking",
        title: "Broken export marker",
        description: "A blocking, deterministic issue.",
        status: "open",
        detectionMethod: "deterministic",
      })
      .returning({ id: schema.manuscriptFindings.id });

    // The progress-sync call path (`withIssues: false`) must agree with
    // the full-page call path — both must see the blocker.
    const syncPath = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(syncPath.blockingFindingsCount).toBe(1);
    expect(syncPath.readyForUpload).toBe(false);

    const fullPath = await derivePublishingState(projectId, ownerId);
    expect(fullPath.readyForUpload).toBe(false);
    expect(fullPath.issues.some((issue) => issue.severity === "blocking")).toBe(true);

    // Resolving the blocker restores eligibility, since every other
    // requirement is already satisfied.
    await db
      .update(schema.manuscriptFindings)
      .set({ status: "resolved" })
      .where(eq(schema.manuscriptFindings.id, finding.id));

    const afterResolve = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(afterResolve.blockingFindingsCount).toBe(0);
    expect(afterResolve.readyForUpload).toBe(true);

    const afterResolveFull = await derivePublishingState(projectId, ownerId);
    expect(afterResolveFull.readyForUpload).toBe(true);
    expect(afterResolveFull.issues.some((issue) => issue.severity === "blocking")).toBe(false);

    await cleanupProject(projectId, ownerId);
  });

  it("a non-blocking (e.g. high-severity, AI-authored) open finding never affects readyForUpload", async () => {
    if (!db) return;
    const { ownerId, projectId, manuscriptId } =
      await prepareReadyProject("Ready With AI Warning");
    await db.insert(schema.manuscriptFindings).values({
      manuscriptId,
      projectId,
      userId: ownerId,
      findingType: "unsupported-claim",
      severity: "high",
      title: "Possible unsupported claim",
      description: "An AI-authored, non-blocking finding.",
      status: "open",
      detectionMethod: "ai",
    });
    const derived = await derivePublishingState(projectId, ownerId, { withIssues: false });
    expect(derived.blockingFindingsCount).toBe(0);
    expect(derived.readyForUpload).toBe(true);
    await cleanupProject(projectId, ownerId);
  });
});
