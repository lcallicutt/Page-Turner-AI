import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Regression coverage for a focused Bugbot remediation round on Phase 6
 * publishing:
 *
 * - The metadata concurrency token is refreshed by the server on every
 *   successful save, so a second save in the same session is not rejected
 *   as though another tab had changed the row, while a genuine
 *   stale-session conflict is still caught.
 * - Missing/invalid resources on the publishing AI route resolve to a
 *   typed 404/400, never a generic 500.
 * - AI-generated descriptions are routed through the same allow-list
 *   sanitizer a manual save uses, with parity and an injection check.
 *
 * `getCurrentUserId()` resolves through Clerk's `auth()`, so it is mocked
 * to a fixed Clerk id backed by a real fixture row — every other layer
 * (ownership checks, ActionResult shape, the AI generation gateway) runs
 * for real against Postgres.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

process.env.AI_PROVIDER = "mock";
process.env.ANTHROPIC_API_KEY = "";

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));
// Outside an actual Next.js request, revalidatePath throws ("static
// generation store missing") — neutralize it the way a request context
// would, since these tests exercise the action's data effects, not
// Next's cache invalidation.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const CLERK_USER_ID = `pub_actions_${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}`;
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: CLERK_USER_ID }),
}));

/** Overridden per-test to inject adversarial or distinctive AI output. */
let descriptionOverride: string | null = null;
vi.mock("@/lib/ai/provider", async () => {
  const { createMockProvider } = await import("@/lib/ai/providers/mock");
  const inner = createMockProvider();
  return {
    getAiProvider: () => ({
      name: "mock" as const,
      generateStructured: async (request: Parameters<typeof inner.generateStructured>[0]) => {
        const result = await inner.generateStructured(request);
        if (
          descriptionOverride !== null &&
          (request.kind === "book-description-generation" ||
            request.kind === "book-description-revision")
        ) {
          return {
            ...result,
            output: { ...(result.output as object), full_description: descriptionOverride },
          };
        }
        return result;
      },
    }),
  };
});

const { saveMetadataAction } = await import("@/lib/actions/publishing");
const { ensurePublishingProfile } = await import("@/lib/publishing/publishing-service");
const { sanitizeRichText, richTextToPlainText, countWords } =
  await import("@/lib/manuscript/rich-text");
const { POST } = await import("@/app/api/projects/[projectId]/ai/publishing/route");

function postPublishingAi(projectId: string, body: unknown) {
  return POST(
    new Request(`http://test.local/api/projects/${projectId}/ai/publishing`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ projectId }) },
  );
}

describeIfDb("publishing actions and the AI route against a real database", () => {
  let ownerId: string;
  let projectId: string;

  beforeAll(async () => {
    if (!db) return;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: CLERK_USER_ID, email: "pub-actions@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Actions And AI Route Test Book" })
      .returning({ id: schema.projects.id });
    projectId = project.id;
    await ensurePublishingProfile(projectId, ownerId);
  });

  afterAll(async () => {
    if (!db || !pool) return;
    await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await pool.end();
  });

  describe("metadata concurrency token", () => {
    const baseInput = {
      language: "English",
      bookTitle: "Working Title",
      subtitle: null,
      seriesName: null,
      seriesNumber: null,
      editionNumber: null,
      authorName: "A. Author",
      contributors: [],
      publisherName: null,
      imprintName: null,
      publicationDate: null,
      primaryAudience: null,
      minimumReaderAge: null,
      maximumReaderAge: null,
      adultContentFlag: false,
      publicDomainFlag: false,
      aiContentDisclosureNotes: null,
      metadataNotes: null,
    };

    it("first save succeeds with no token and returns a fresh one", async () => {
      const result = await saveMetadataAction({
        projectId,
        ...baseInput,
        baseUpdatedAt: null,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(typeof result.data.updatedAt).toBe("string");
    });

    it("a second save in the same session, using the token the first save returned, succeeds", async () => {
      const first = await saveMetadataAction({
        projectId,
        ...baseInput,
        bookTitle: "Second Save Setup",
        baseUpdatedAt: null,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      // This is exactly what MetadataForm now does: adopt the server's
      // fresh token before the next save, instead of keeping the token the
      // form loaded on mount.
      const second = await saveMetadataAction({
        projectId,
        ...baseInput,
        bookTitle: "Second Save Applied",
        baseUpdatedAt: first.data.updatedAt,
      });
      expect(second.ok).toBe(true);
    });

    it("rejects a save whose token is stale because another session actually updated the row", async () => {
      const first = await saveMetadataAction({
        projectId,
        ...baseInput,
        bookTitle: "Stale Setup",
        baseUpdatedAt: null,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const staleToken = first.data.updatedAt;

      // A genuinely different session updates the row after this one loaded it.
      const other = await saveMetadataAction({
        projectId,
        ...baseInput,
        bookTitle: "Changed By Another Tab",
        baseUpdatedAt: staleToken,
      });
      expect(other.ok).toBe(true);

      const conflicting = await saveMetadataAction({
        projectId,
        ...baseInput,
        bookTitle: "Should Be Rejected",
        baseUpdatedAt: staleToken,
      });
      expect(conflicting.ok).toBe(false);
      if (conflicting.ok) return;
      expect(conflicting.error).toMatch(/saved elsewhere/i);
    });

    it("recovers from a stale conflict once the token is refreshed", async () => {
      const first = await saveMetadataAction({
        projectId,
        ...baseInput,
        bookTitle: "Recovery Setup",
        baseUpdatedAt: null,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      const [row] = await db!
        .select()
        .from(schema.bookMetadata)
        .where(eq(schema.bookMetadata.projectId, projectId))
        .limit(1);
      const freshToken = row.updatedAt.toISOString();

      const recovered = await saveMetadataAction({
        projectId,
        ...baseInput,
        bookTitle: "Recovered",
        baseUpdatedAt: freshToken,
      });
      expect(recovered.ok).toBe(true);
    });
  });

  describe("missing/invalid resources return a typed 404/400, never a 500", () => {
    it("a description revision missing its descriptionId is a 400, not a 500", async () => {
      const res = await postPublishingAi(projectId, { tool: "description-revision" });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.ok).toBe(false);
      expect(json.error).not.toMatch(/error|exception|undefined|null|stack/i);
    });

    it("a description revision for a nonexistent draft is a safe 404", async () => {
      const res = await postPublishingAi(projectId, {
        tool: "description-revision",
        descriptionId: "00000000-0000-4000-8000-000000000000",
      });
      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.ok).toBe(false);
    });

    it("keywords missing a keywordSetId is a 400, not a 500", async () => {
      const res = await postPublishingAi(projectId, { tool: "keywords" });
      expect(res.status).toBe(400);
    });

    it("keywords for a nonexistent keyword set is a safe 404", async () => {
      const res = await postPublishingAi(projectId, {
        tool: "keywords",
        keywordSetId: "00000000-0000-4000-8000-000000000001",
      });
      expect(res.status).toBe(404);
    });
  });

  describe("AI-generated descriptions are sanitized like a manual save", () => {
    it("strips injected markup and matches what sanitizing the same raw HTML directly would produce", async () => {
      descriptionOverride =
        "Hello <script>alert(1)</script> world.\n\n" +
        'Second paragraph with <img src="x" onerror="alert(2)"> and more text, plus a <strong>bold</strong> word.';
      try {
        const res = await postPublishingAi(projectId, { tool: "description" });
        expect(res.status).toBe(200);
        const json = await res.json();
        const descriptionId = json.data.descriptionId as string;

        const [row] = await db!
          .select()
          .from(schema.bookDescriptions)
          .where(eq(schema.bookDescriptions.id, descriptionId))
          .limit(1);

        // The injection never survives.
        expect(row.content).not.toContain("<script");
        expect(row.content).not.toContain("onerror");
        expect(row.content).not.toContain("alert(1)");
        expect(row.content).not.toContain("alert(2)");

        // Parity: the exact same allow-list sanitizer, given the same raw
        // (unescaped) paragraph-wrapped HTML a manual save would receive,
        // produces byte-identical output.
        const rawHtml = descriptionOverride
          .split(/\n{2,}/)
          .map((part) => part.trim())
          .filter(Boolean)
          .map((part) => `<p>${part}</p>`)
          .join("");
        const expectedContent = sanitizeRichText(rawHtml, 12_000);
        expect(row.content).toBe(expectedContent);
        expect(row.plainTextContent).toBe(richTextToPlainText(expectedContent));
        expect(row.wordCount).toBe(countWords(expectedContent));
        expect(row.characterCount).toBe(row.plainTextContent.length);

        // Allowed formatting is preserved, not just the unsafe parts removed.
        expect(row.content).toContain("<strong>bold</strong>");
      } finally {
        descriptionOverride = null;
      }
    });
  });
});
