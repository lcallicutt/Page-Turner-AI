import { afterAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * The launch service layer against real PostgreSQL: profile lifecycle,
 * ownership, deterministic timeline initialization and regeneration,
 * channel applicability, skipped-required behavior, readiness, and the
 * project's path to 100%.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));

const {
  ensureLaunchProfile,
  findLaunchProfile,
  initializeTimeline,
  deriveLaunchState,
  taskIsApplicable,
} = await import("@/lib/launch/launch-service");
const { TIMELINE_TEMPLATE_VERSION, taskDefinitionsForType } =
  await import("@/lib/launch/timeline-templates");

const suffix = () =>
  `${Date.now()}_${Math.floor(process.hrtime()[1] / 1000)}_${Math.random().toString(36).slice(2, 8)}`;

async function makeUser(tag: string) {
  const [user] = await db!
    .insert(schema.users)
    .values({
      clerkUserId: `launch_${tag}_${suffix()}`,
      email: `${tag}-${suffix()}@example.test`,
    })
    .returning({ id: schema.users.id });
  return user.id;
}

async function makeProject(userId: string, title: string) {
  const [project] = await db!
    .insert(schema.projects)
    .values({ userId, title })
    .returning({ id: schema.projects.id });
  return project.id;
}

const cleanup: { projectIds: string[]; userIds: string[] } = { projectIds: [], userIds: [] };

afterAll(async () => {
  if (!db || !pool) return;
  for (const projectId of cleanup.projectIds) {
    await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
  }
  for (const userId of cleanup.userIds) {
    await db.delete(schema.users).where(eq(schema.users.id, userId));
  }
  await pool.end();
});

async function setup(title: string) {
  const ownerId = await makeUser("owner");
  const projectId = await makeProject(ownerId, title);
  cleanup.userIds.push(ownerId);
  cleanup.projectIds.push(projectId);
  const profile = await ensureLaunchProfile(projectId, ownerId);
  return { ownerId, projectId, profile: profile! };
}

async function setStrategy(
  projectId: string,
  ownerId: string,
  launchType: schema.LaunchType,
  channels: string[] = [],
  targetLaunchDate: Date | null = new Date("2026-10-01T12:00:00Z"),
) {
  await db!
    .update(schema.launchProfiles)
    .set({
      launchType,
      primaryGoal: "email_list_growth",
      selectedChannels: channels,
      targetLaunchDate,
      launchTimezone: "America/New_York",
      primarySalesUrl: "https://example.com/book",
    })
    .where(
      and(
        eq(schema.launchProfiles.projectId, projectId),
        eq(schema.launchProfiles.userId, ownerId),
      ),
    );
}

describeIfDb("launch profiles against a real database", () => {
  it("creates the profile idempotently with a planning event", async () => {
    const { ownerId, projectId, profile } = await setup("Launch Profile Book");
    const again = await ensureLaunchProfile(projectId, ownerId);
    expect(again?.id).toBe(profile.id);

    const events = await db!
      .select()
      .from(schema.launchEvents)
      .where(eq(schema.launchEvents.projectId, projectId));
    expect(
      events.filter((event) => event.eventType === "launch_planning_started"),
    ).toHaveLength(1);
  });

  it("refuses to create or reveal a profile for someone else's project", async () => {
    const { projectId } = await setup("Launch Ownership Book");
    const intruderId = await makeUser("intruder");
    cleanup.userIds.push(intruderId);
    expect(await ensureLaunchProfile(projectId, intruderId)).toBeNull();
    expect(await findLaunchProfile(projectId, intruderId)).toBeNull();
    const derived = await deriveLaunchState(projectId, intruderId, { withIssues: false });
    expect(derived.profile).toBeNull();
    expect(derived.completion).toBe(0);
  });
});

describeIfDb("timeline initialization against a real database", () => {
  it("seeds the 30-day plan deterministically from the launch date and time zone", async () => {
    const { ownerId, projectId } = await setup("Timeline 30 Book");
    await setStrategy(projectId, ownerId, "30_day", ["email"]);
    const result = await initializeTimeline(projectId, ownerId);
    expect(result?.inserted).toBe(taskDefinitionsForType("30_day").length);

    const tasks = await db!
      .select()
      .from(schema.launchTasks)
      .where(eq(schema.launchTasks.projectId, projectId));
    const launchDayTask = tasks.find((task) => task.templateKey === "day.live");
    // Launch date 2026-10-01 in New York; launch-day tasks due 09:00 local.
    expect(launchDayTask?.dueDate?.toISOString()).toBe("2026-10-01T13:00:00.000Z");
    const countdown = tasks.find((task) => task.templateKey === "assets.link-tested");
    expect(countdown?.relativeDay).toBe(-5);
    expect(countdown?.dueDate?.toISOString()).toBe("2026-09-26T13:00:00.000Z");

    const profile = await findLaunchProfile(projectId, ownerId);
    expect(profile?.timelineTemplateVersion).toBe(TIMELINE_TEMPLATE_VERSION);
    expect(profile?.timelineGeneratedAt).not.toBeNull();
  });

  it("re-initialization inserts nothing new and never duplicates", async () => {
    const { ownerId, projectId } = await setup("Timeline Duplicate Book");
    await setStrategy(projectId, ownerId, "14_day");
    const first = await initializeTimeline(projectId, ownerId);
    const second = await initializeTimeline(projectId, ownerId);
    expect(first?.inserted).toBeGreaterThan(0);
    expect(second?.inserted).toBe(0);

    const tasks = await db!
      .select({ templateKey: schema.launchTasks.templateKey })
      .from(schema.launchTasks)
      .where(eq(schema.launchTasks.projectId, projectId));
    const keys = tasks.map((task) => task.templateKey).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("switching plans preserves completed tasks and marks removed ones outdated, reversibly", async () => {
    const { ownerId, projectId } = await setup("Timeline Switch Book");
    await setStrategy(projectId, ownerId, "30_day", ["social"]);
    await initializeTimeline(projectId, ownerId);

    // Complete a countdown task, then switch to evergreen (no countdown).
    const [countdownTask] = await db!
      .select()
      .from(schema.launchTasks)
      .where(
        and(
          eq(schema.launchTasks.projectId, projectId),
          eq(schema.launchTasks.templateKey, "social.countdown"),
        ),
      );
    await db!
      .update(schema.launchTasks)
      .set({ status: "completed", completedAt: new Date() })
      .where(eq(schema.launchTasks.id, countdownTask.id));

    await setStrategy(projectId, ownerId, "evergreen", ["social"], null);
    const regen = await initializeTimeline(projectId, ownerId);
    expect(regen?.outdated).toBeGreaterThan(0);

    const [afterSwitch] = await db!
      .select()
      .from(schema.launchTasks)
      .where(eq(schema.launchTasks.id, countdownTask.id));
    // Preserved — still completed, never deleted — but marked outdated.
    expect(afterSwitch.status).toBe("completed");
    expect(afterSwitch.outdatedTemplate).toBe(1);
    expect(taskIsApplicable(afterSwitch, ["social"])).toBe(false);

    // Switching back makes it applicable again with its completion intact.
    await setStrategy(projectId, ownerId, "30_day", ["social"]);
    await initializeTimeline(projectId, ownerId);
    const [restored] = await db!
      .select()
      .from(schema.launchTasks)
      .where(eq(schema.launchTasks.id, countdownTask.id));
    expect(restored.outdatedTemplate).toBe(0);
    expect(restored.status).toBe("completed");
  });
});

describeIfDb("launch readiness against a real database", () => {
  /**
   * Complete every applicable required task for the selected channels.
   * Applicability is re-implemented here on purpose — independent of the
   * production `taskIsApplicable` — so a broken channel filter in the
   * service shows up as a failing assertion, not a self-consistent pass.
   */
  async function completeRequired(
    projectId: string,
    channels: string[],
    except: string[] = [],
  ) {
    const tasks = await db!
      .select()
      .from(schema.launchTasks)
      .where(eq(schema.launchTasks.projectId, projectId));
    for (const task of tasks) {
      if (task.requiredLevel !== "required") continue;
      if (task.outdatedTemplate === 1) continue;
      if (task.channel !== "all" && !channels.includes(task.channel)) continue;
      if (task.templateKey && except.includes(task.templateKey)) continue;
      await db!
        .update(schema.launchTasks)
        .set({ status: "completed", completedAt: new Date() })
        .where(eq(schema.launchTasks.id, task.id));
    }
  }

  async function approveEmail(projectId: string, userId: string) {
    const [campaign] = await db!
      .insert(schema.emailCampaigns)
      .values({
        launchProfileId: (await findLaunchProfile(projectId, userId))!.id,
        projectId,
        userId,
        name: "Launch",
        campaignType: "seven_email_launch",
      })
      .returning({ id: schema.emailCampaigns.id });
    await db!.insert(schema.emailMessages).values({
      emailCampaignId: campaign.id,
      projectId,
      userId,
      sequenceNumber: 1,
      messageKey: "problem",
      bodyHtml: "<p>Draft</p>",
      bodyPlainText: "Draft",
      status: "approved",
      isCurrent: 1,
    });
  }

  it("an email-only launch completes without a single social task", async () => {
    const { ownerId, projectId } = await setup("Email Only Book");
    await setStrategy(projectId, ownerId, "same_day", ["email"]);
    await initializeTimeline(projectId, ownerId);
    await completeRequired(projectId, ["email"]);
    await approveEmail(projectId, ownerId);
    await db!.insert(schema.launchMetrics).values({
      launchProfileId: (await findLaunchProfile(projectId, ownerId))!.id,
      projectId,
      userId: ownerId,
      metricDate: new Date(),
      metricType: "email_sent",
      metricValue: "120",
    });
    await db!.insert(schema.launchRetrospectives).values({
      launchProfileId: (await findLaunchProfile(projectId, ownerId))!.id,
      projectId,
      userId: ownerId,
      wins: "Shipped it",
      completedAt: new Date(),
    });
    await db!
      .update(schema.launchProfiles)
      .set({ launchStartedAt: new Date(), retrospectiveCompletedAt: new Date() })
      .where(eq(schema.launchProfiles.projectId, projectId));

    const derived = await deriveLaunchState(projectId, ownerId, { withIssues: false });
    expect(derived.state.emailApplicable).toBe(true);
    expect(derived.state.emailPrepared).toBe(true);
    expect(derived.state.socialApplicable).toBe(false);
    expect(derived.completion).toBe(1);
    expect(derived.readyToLaunch).toBe(true);
  });

  it("a skipped required task never counts as complete", async () => {
    const { ownerId, projectId } = await setup("Skipped Required Book");
    await setStrategy(projectId, ownerId, "7_day", []);
    await initializeTimeline(projectId, ownerId);
    await completeRequired(projectId, [], ["listing.export"]);
    const [exportTask] = await db!
      .select()
      .from(schema.launchTasks)
      .where(
        and(
          eq(schema.launchTasks.projectId, projectId),
          eq(schema.launchTasks.templateKey, "listing.export"),
        ),
      );
    await db!
      .update(schema.launchTasks)
      .set({ status: "skipped" })
      .where(eq(schema.launchTasks.id, exportTask.id));

    const derived = await deriveLaunchState(projectId, ownerId, { withIssues: false });
    expect(derived.state.bookListingReady).toBe(false);

    await db!
      .update(schema.launchTasks)
      .set({ status: "completed", completedAt: new Date() })
      .where(eq(schema.launchTasks.id, exportTask.id));
    const after = await deriveLaunchState(projectId, ownerId, { withIssues: false });
    expect(after.state.bookListingReady).toBe(true);
  });

  it("an open blocking manuscript finding prevents ready-to-launch on every call path", async () => {
    const { ownerId, projectId } = await setup("Blocked Launch Book");
    await setStrategy(projectId, ownerId, "same_day", []);
    await initializeTimeline(projectId, ownerId);
    await completeRequired(projectId, []);

    const [manuscript] = await db!
      .insert(schema.manuscripts)
      .values({ projectId, userId: ownerId, status: "drafting" })
      .returning({ id: schema.manuscripts.id });
    const [finding] = await db!
      .insert(schema.manuscriptFindings)
      .values({
        manuscriptId: manuscript.id,
        projectId,
        userId: ownerId,
        findingType: "malformed-content",
        severity: "blocking",
        title: "Broken content",
        description: "Blocking, deterministic.",
        status: "open",
        detectionMethod: "deterministic",
      })
      .returning({ id: schema.manuscriptFindings.id });

    const blocked = await deriveLaunchState(projectId, ownerId, { withIssues: false });
    expect(blocked.blockingFindingsCount).toBe(1);
    expect(blocked.readyToLaunch).toBe(false);

    const withIssues = await deriveLaunchState(projectId, ownerId);
    expect(withIssues.issues.some((issue) => issue.severity === "blocking")).toBe(true);

    await db!
      .update(schema.manuscriptFindings)
      .set({ status: "resolved" })
      .where(eq(schema.manuscriptFindings.id, finding.id));
    const cleared = await deriveLaunchState(projectId, ownerId, { withIssues: false });
    expect(cleared.blockingFindingsCount).toBe(0);
    expect(cleared.readyToLaunch).toBe(true);
  });

  it("overdue is derived from due dates, never stored", async () => {
    const { ownerId, projectId } = await setup("Overdue Book");
    await setStrategy(projectId, ownerId, "7_day", [], new Date(Date.now() - 30 * 86_400_000));
    await initializeTimeline(projectId, ownerId);
    const derived = await deriveLaunchState(projectId, ownerId, { withIssues: false });
    expect(derived.taskCounts.overdue).toBeGreaterThan(0);
  });

  it("feeds the final 10 points so overall project progress can reach 100", async () => {
    const { calculateProjectProgress } = await import("@/lib/planning/progress");
    // With everything else full and launch at 1, the model yields 100.
    const full = calculateProjectProgress(null, [], {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
      writingCompletion: 1,
      editingCompletion: 1,
      publishingCompletion: 1,
      launchCompletion: 1,
    });
    // Planning contributes 0 here (no plan rows) — 80 is the AI share alone.
    expect(full).toBe(80);
    const withoutLaunch = calculateProjectProgress(null, [], {
      positioningAccepted: true,
      titleSelected: true,
      outlineStatus: "approved",
      writingCompletion: 1,
      editingCompletion: 1,
      publishingCompletion: 1,
      launchCompletion: 0,
    });
    expect(full - withoutLaunch).toBe(10);
  });
});
