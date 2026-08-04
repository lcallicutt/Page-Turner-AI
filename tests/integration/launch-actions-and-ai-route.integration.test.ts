import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Launch server actions and the AI launch route against real PostgreSQL:
 * the strategy concurrency token, campaign creation and seeding,
 * version-preserving saves through the shared sanitizer, AI drafts that
 * stay unapproved, honest-review safeguards, manual-only metrics, the
 * retrospective, and cross-user denial.
 *
 * Clerk's `auth()` is mocked to a fixture user; everything else runs for
 * real. `AI_PROVIDER=mock` — no real Anthropic call is possible here.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

process.env.AI_PROVIDER = "mock";
process.env.ANTHROPIC_API_KEY = "";

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

let activeClerkId = `launch_actions_${Date.now()}`;
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: activeClerkId }),
}));

/** Overridden per-test to inject adversarial AI output. */
let emailBodyOverride: string | null = null;
vi.mock("@/lib/ai/provider", async () => {
  const { createMockProvider } = await import("@/lib/ai/providers/mock");
  const inner = createMockProvider();
  return {
    getAiProvider: () => ({
      name: "mock" as const,
      generateStructured: async (request: Parameters<typeof inner.generateStructured>[0]) => {
        const result = await inner.generateStructured(request);
        if (
          emailBodyOverride !== null &&
          (request.kind === "launch-email-message" || request.kind === "launch-email-revision")
        ) {
          return {
            ...result,
            output: { ...(result.output as object), body: emailBodyOverride },
          };
        }
        return result;
      },
    }),
  };
});

const OWNER_CLERK_ID = activeClerkId;
const INTRUDER_CLERK_ID = `launch_intruder_${Date.now()}`;

const {
  approveEmailMessageAction,
  createEmailCampaignAction,
  createSocialCampaignAction,
  recordLaunchMetricAction,
  saveEmailMessageAction,
  saveLaunchStrategyAction,
  saveRetrospectiveAction,
  saveReviewWorkflowAction,
  saveSocialPostAction,
  startLaunchPlanningAction,
} = await import("@/lib/actions/launch");
const { POST } = await import("@/app/api/projects/[projectId]/ai/launch/route");
const { findLaunchProfile } = await import("@/lib/launch/launch-service");

function postLaunchAi(projectId: string, body: unknown) {
  return POST(
    new Request(`http://test.local/api/projects/${projectId}/ai/launch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ projectId }) },
  );
}

describeIfDb("launch actions and the AI route against a real database", () => {
  let ownerId: string;
  let intruderId: string;
  let projectId: string;

  beforeAll(async () => {
    if (!db) return;
    const [owner] = await db
      .insert(schema.users)
      .values({ clerkUserId: OWNER_CLERK_ID, email: "launch-actions@example.test" })
      .returning({ id: schema.users.id });
    ownerId = owner.id;
    const [intruder] = await db
      .insert(schema.users)
      .values({ clerkUserId: INTRUDER_CLERK_ID, email: "launch-intruder@example.test" })
      .returning({ id: schema.users.id });
    intruderId = intruder.id;
    const [project] = await db
      .insert(schema.projects)
      .values({ userId: ownerId, title: "Launch Actions Test Book" })
      .returning({ id: schema.projects.id });
    projectId = project.id;
    const started = await startLaunchPlanningAction({ projectId });
    expect(started.ok).toBe(true);
  });

  afterAll(async () => {
    if (!db || !pool) return;
    await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
    await db.delete(schema.users).where(eq(schema.users.id, ownerId));
    await db.delete(schema.users).where(eq(schema.users.id, intruderId));
    await pool.end();
  });

  const strategyInput = {
    launchType: "14_day" as const,
    primaryGoal: "email_list_growth" as const,
    secondaryGoals: [],
    selectedChannels: ["email" as const],
    targetLaunchDate: "2026-10-01",
    launchTimezone: "America/New_York",
    budgetCurrency: "USD",
    primarySalesUrl: "https://example.com/book",
  };

  describe("strategy concurrency token", () => {
    it("first save succeeds without a token and returns a fresh one; the returned token supports a second save; a stale token conflicts; refresh recovers", async () => {
      const first = await saveLaunchStrategyAction({
        projectId,
        ...strategyInput,
        baseUpdatedAt: null,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const firstToken = first.data.updatedAt;

      const second = await saveLaunchStrategyAction({
        projectId,
        ...strategyInput,
        strategyNotes: "Second save in the same session",
        baseUpdatedAt: firstToken,
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;

      // The first token is now genuinely stale — another "session" wrote.
      const conflicting = await saveLaunchStrategyAction({
        projectId,
        ...strategyInput,
        baseUpdatedAt: firstToken,
      });
      expect(conflicting.ok).toBe(false);
      if (conflicting.ok) return;
      expect(conflicting.error).toMatch(/saved elsewhere/i);

      const recovered = await saveLaunchStrategyAction({
        projectId,
        ...strategyInput,
        baseUpdatedAt: second.data.updatedAt,
      });
      expect(recovered.ok).toBe(true);
    });

    it("rejects an unsafe sales URL", async () => {
      const result = await saveLaunchStrategyAction({
        projectId,
        ...strategyInput,
        primarySalesUrl: "javascript:alert(1)",
        baseUpdatedAt: null,
      });
      expect(result.ok).toBe(false);
    });
  });

  describe("email campaigns and versioned messages", () => {
    let campaignId: string;

    it("creates a seven-email campaign seeded from the template sequence", async () => {
      const result = await createEmailCampaignAction({
        projectId,
        name: "Launch sequence",
        campaignType: "seven_email_launch",
        seedSequence: true,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      campaignId = result.data.campaignId;

      const messages = await db!
        .select()
        .from(schema.emailMessages)
        .where(eq(schema.emailMessages.emailCampaignId, campaignId));
      expect(messages).toHaveLength(7);
      expect(messages.every((message) => message.status === "draft")).toBe(true);
      expect(messages.every((message) => message.createdBy === "template")).toBe(true);
    });

    it("saving preserves versions and sanitizes HTML through the shared allow-list", async () => {
      const save = await saveEmailMessageAction({
        campaignId,
        messageKey: "problem",
        sequenceNumber: 1,
        subjectLine: "The problem",
        bodyHtml:
          '<p>Hello <script>alert(1)</script> reader</p><p>Real <strong>content</strong> <img src="x" onerror="alert(2)"></p>',
      });
      expect(save.ok).toBe(true);
      if (!save.ok) return;
      expect(save.data.versionNumber).toBe(2);

      const [current] = await db!
        .select()
        .from(schema.emailMessages)
        .where(eq(schema.emailMessages.id, save.data.messageId));
      expect(current.bodyHtml).not.toContain("<script");
      expect(current.bodyHtml).not.toContain("onerror");
      expect(current.bodyHtml).toContain("<strong>content</strong>");
      expect(current.status).toBe("draft");

      const versions = await db!
        .select()
        .from(schema.emailMessages)
        .where(
          and(
            eq(schema.emailMessages.emailCampaignId, campaignId),
            eq(schema.emailMessages.messageKey, "problem"),
          ),
        );
      expect(versions).toHaveLength(2);
      expect(versions.filter((version) => version.isCurrent === 1)).toHaveLength(1);
      expect(versions.find((version) => version.versionNumber === 1)?.status).toBe(
        "superseded",
      );
    });

    it("an AI email draft persists as an unapproved draft; approval is a separate human action", async () => {
      const response = await postLaunchAi(projectId, {
        tool: "email-message",
        campaignId,
        messageKey: "author-story",
        purpose: "Author story",
      });
      expect(response.status).toBe(200);
      const json = await response.json();
      const messageId = json.data.messageId as string;

      const [draft] = await db!
        .select()
        .from(schema.emailMessages)
        .where(eq(schema.emailMessages.id, messageId));
      expect(draft.createdBy).toBe("ai");
      expect(draft.status).toBe("draft");
      expect(draft.generationId).not.toBeNull();
      expect(draft.bodyHtml).not.toContain("<script");

      const approve = await approveEmailMessageAction({ messageId });
      expect(approve.ok).toBe(true);
      const [approved] = await db!
        .select()
        .from(schema.emailMessages)
        .where(eq(schema.emailMessages.id, messageId));
      expect(approved.status).toBe("approved");
    });

    it("adversarial AI output is sanitized by the same shared allow-list as manual saves", async () => {
      emailBodyOverride =
        'Hello <script>alert(1)</script> reader.\n\nSecond paragraph with <img src="x" onerror="alert(2)"> and a <strong>kept</strong> word.';
      try {
        const response = await postLaunchAi(projectId, {
          tool: "email-message",
          campaignId,
          messageKey: "what-they-learn",
          purpose: "What the reader learns",
        });
        expect(response.status).toBe(200);
        const json = await response.json();
        const [row] = await db!
          .select()
          .from(schema.emailMessages)
          .where(eq(schema.emailMessages.id, json.data.messageId as string));
        expect(row.bodyHtml).not.toContain("<script");
        expect(row.bodyHtml).not.toContain("onerror");
        expect(row.bodyHtml).not.toContain("alert(1)");
        expect(row.bodyHtml).toContain("<strong>kept</strong>");
        expect(row.bodyPlainText).not.toContain("alert(1)");
      } finally {
        emailBodyOverride = null;
      }
    });

    it("subject-line generation returns deterministic flags alongside options", async () => {
      const response = await postLaunchAi(projectId, {
        tool: "subject-lines",
        purpose: "Launch announcement",
      });
      expect(response.status).toBe(200);
      const json = await response.json();
      const options = json.data.output.options as { subject_line: string; flags: unknown[] }[];
      expect(options.length).toBeGreaterThanOrEqual(4);
      // The mock's date-urgency option still carries a placeholder — flagged.
      const flagged = options.find((option) => option.subject_line.includes("[AUTHOR"));
      expect(flagged).toBeTruthy();
      expect((flagged!.flags as { code: string }[]).map((flag) => flag.code)).toContain(
        "placeholder",
      );
    });

    it("a missing campaign yields a safe 404, not a 500", async () => {
      const response = await postLaunchAi(projectId, {
        tool: "email-campaign",
        campaignId: "00000000-0000-4000-8000-000000000000",
      });
      expect(response.status).toBe(404);
      const json = await response.json();
      expect(json.ok).toBe(false);
      expect(json.error).not.toMatch(/stack|undefined|internal/i);
    });
  });

  describe("social campaigns and platform-specific posts", () => {
    let campaignId: string;

    it("creates a campaign and AI drafts genuinely platform-specific posts that stay drafts", async () => {
      const created = await createSocialCampaignAction({
        projectId,
        name: "Launch week",
        campaignType: "launch_week",
        selectedPlatforms: ["instagram", "facebook", "linkedin"],
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      campaignId = created.data.campaignId;

      const response = await postLaunchAi(projectId, {
        tool: "social-campaign",
        campaignId,
      });
      expect(response.status).toBe(200);

      const posts = await db!
        .select()
        .from(schema.socialPosts)
        .where(eq(schema.socialPosts.socialCampaignId, campaignId));
      expect(posts.length).toBeGreaterThanOrEqual(3);
      expect(posts.every((post) => post.status === "draft")).toBe(true);
      expect(posts.every((post) => post.createdBy === "ai")).toBe(true);

      // Platform adaptations differ in substance, not just the label.
      const announcement = posts.filter((post) => post.postKey === "announcement");
      const captions = new Set(announcement.map((post) => post.caption));
      expect(announcement.length).toBeGreaterThanOrEqual(3);
      expect(captions.size).toBe(announcement.length);
    });

    it("manual saves preserve versions and strip pasted markup from captions", async () => {
      const save = await saveSocialPostAction({
        campaignId,
        postKey: "launch-day",
        platform: "instagram",
        contentType: "launch_day",
        caption: "It's here <script>alert(1)</script> today.",
        hashtags: ["newbook"],
      });
      expect(save.ok).toBe(true);
      if (!save.ok) return;
      const [post] = await db!
        .select()
        .from(schema.socialPosts)
        .where(eq(schema.socialPosts.id, save.data.postId));
      expect(post.caption).not.toContain("<script");
      expect(post.caption).not.toContain("alert(1)");
      expect(post.caption).toContain("It's here");
      expect(post.status).toBe("draft");
    });
  });

  describe("honest review workflow", () => {
    it("flags risky wording without blocking the save", async () => {
      const result = await saveReviewWorkflowAction({
        projectId,
        workflowName: "Reader reviews",
        requestText: "Please leave a five-star review if you enjoyed the book!",
        status: "draft",
        honestyAcknowledged: false,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const codes = result.data.flags.map((flag) => flag.code);
      expect(codes).toContain("five-star");
      expect(codes).toContain("conditional");
    });

    it("refuses to mark the workflow ready without the honesty acknowledgment", async () => {
      const refused = await saveReviewWorkflowAction({
        projectId,
        workflowName: "Reader reviews",
        requestText: "An honest review, whatever you thought, helps other readers.",
        status: "ready",
        honestyAcknowledged: false,
      });
      expect(refused.ok).toBe(false);

      const accepted = await saveReviewWorkflowAction({
        projectId,
        workflowName: "Reader reviews",
        requestText: "An honest review, whatever you thought, helps other readers.",
        status: "ready",
        honestyAcknowledged: true,
      });
      expect(accepted.ok).toBe(true);
      if (!accepted.ok) return;
      expect(accepted.data.flags).toEqual([]);
    });

    it("the AI review-request tool layers deterministic checks over the model's own flags", async () => {
      const response = await postLaunchAi(projectId, { tool: "review-request" });
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.data.output.request_text.toLowerCase()).toContain("honest");
      expect(Array.isArray(json.data.output.risk_flags)).toBe(true);
    });
  });

  describe("metrics and retrospective", () => {
    it("metrics are stored as manual entries only", async () => {
      const result = await recordLaunchMetricAction({
        projectId,
        metricDate: "2026-10-02",
        metricType: "email_sent",
        metricValue: 120,
        metricUnit: "count",
      });
      expect(result.ok).toBe(true);
      const [metric] = await db!
        .select()
        .from(schema.launchMetrics)
        .where(eq(schema.launchMetrics.projectId, projectId));
      expect(metric.source).toBe("manual");
    });

    it("the AI retrospective summarizes only recorded notes and lists missing data", async () => {
      // No notes yet → the tool refuses with a 400 rather than inventing.
      await db!
        .delete(schema.launchRetrospectives)
        .where(eq(schema.launchRetrospectives.projectId, projectId));
      const empty = await postLaunchAi(projectId, { tool: "retrospective" });
      expect(empty.status).toBe(400);

      const saved = await saveRetrospectiveAction({
        projectId,
        wins: "The email sequence landed on time.",
        challenges: "Social posting fell behind.",
        markComplete: false,
      });
      expect(saved.ok).toBe(true);

      const response = await postLaunchAi(projectId, { tool: "retrospective" });
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.data.output.missing_information.length).toBeGreaterThan(0);
      const text = JSON.stringify(json.data.output).toLowerCase();
      expect(text).not.toMatch(/\b\d+ (copies|sales)\b|bestseller|guaranteed/);
    });

    it("completing the retrospective stamps the profile", async () => {
      const result = await saveRetrospectiveAction({
        projectId,
        wins: "The email sequence landed on time.",
        markComplete: true,
      });
      expect(result.ok).toBe(true);
      const profile = await findLaunchProfile(projectId, ownerId);
      expect(profile?.retrospectiveCompletedAt).not.toBeNull();
    });
  });

  describe("cross-user denial", () => {
    it("an intruder cannot read, modify, or AI-draft into another user's launch", async () => {
      const [campaign] = await db!
        .select({ id: schema.emailCampaigns.id })
        .from(schema.emailCampaigns)
        .where(eq(schema.emailCampaigns.projectId, projectId))
        .limit(1);

      activeClerkId = INTRUDER_CLERK_ID;
      try {
        const strategyDenied = await saveLaunchStrategyAction({
          projectId,
          ...strategyInput,
          baseUpdatedAt: null,
        });
        expect(strategyDenied.ok).toBe(false);
        if (!strategyDenied.ok) expect(strategyDenied.error).toMatch(/could not be found/i);

        const messageDenied = await saveEmailMessageAction({
          campaignId: campaign.id,
          messageKey: "problem",
          sequenceNumber: 1,
          bodyHtml: "<p>hijack</p>",
        });
        expect(messageDenied.ok).toBe(false);

        const aiDenied = await postLaunchAi(projectId, {
          tool: "email-message",
          campaignId: campaign.id,
          messageKey: "problem",
          purpose: "hijack",
        });
        // The project itself is not theirs: indistinguishable safe 404.
        expect(aiDenied.status).toBe(404);
      } finally {
        activeClerkId = OWNER_CLERK_ID;
      }
    });
  });
});
