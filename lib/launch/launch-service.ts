import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  emailMessages,
  launchEvents,
  launchMetrics,
  launchMilestones,
  launchProfiles,
  launchRetrospectives,
  launchTasks,
  reviewRequestWorkflows,
  socialPosts,
  type LaunchEvent,
  type LaunchProfile,
  type LaunchTask,
} from "@/db/schema";
import { findOwnedProject } from "@/lib/db/projects";
import { findManuscript } from "@/lib/db/manuscript";
import { countFindings } from "@/lib/manuscript/findings-service";
import { derivePublishingState } from "@/lib/publishing/publishing-service";
import {
  LAUNCH_MILESTONE_DEFINITIONS,
  STAGE_OFFSETS,
  TIMELINE_TEMPLATE_VERSION,
  dueDateFor,
  milestoneDefinitionsForType,
  taskDefinitionsForType,
} from "./timeline-templates";
import {
  EMPTY_LAUNCH_PROGRESS,
  calculateLaunchCompletion,
  isReadyToLaunch,
  type LaunchIssue,
  type LaunchProgressState,
} from "./readiness";

/**
 * The launch workspace's data layer.
 *
 * Every readiness figure, completion fraction, and applicability decision
 * is derived here from stored rows. A client never supplies a completion
 * total, a launch status change it did not make through an owned action,
 * or a readiness value; AI never touches any of it.
 */

export async function findLaunchProfile(
  projectId: string,
  userId: string,
): Promise<LaunchProfile | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(launchProfiles)
    .where(and(eq(launchProfiles.projectId, projectId), eq(launchProfiles.userId, userId)))
    .limit(1);
  return row ?? null;
}

/**
 * Create the launch workspace on first entry — one primary launch
 * profile per project (unique on project_id). Idempotent: a second call
 * returns the existing profile untouched.
 */
export async function ensureLaunchProfile(
  projectId: string,
  userId: string,
): Promise<LaunchProfile | null> {
  const project = await findOwnedProject(projectId, userId);
  if (!project) return null;

  const existing = await findLaunchProfile(projectId, userId);
  if (existing) return existing;

  const db = getDb();
  const [row] = await db
    .insert(launchProfiles)
    .values({ projectId, userId, launchStatus: "planning" })
    .onConflictDoNothing()
    .returning();
  const profile = row ?? (await findLaunchProfile(projectId, userId));
  if (row && profile) {
    await recordLaunchEvent({
      launchProfileId: profile.id,
      projectId,
      userId,
      eventType: "launch_planning_started",
      title: "Launch planning started",
    });
  }
  return profile;
}

export async function recordLaunchEvent(params: {
  launchProfileId: string;
  projectId: string;
  userId: string;
  eventType: LaunchEvent["eventType"];
  title: string;
  description?: string | null;
  externalUrl?: string | null;
  eventDate?: Date;
  metadata?: Record<string, string | number>;
}): Promise<void> {
  const db = getDb();
  await db.insert(launchEvents).values({
    launchProfileId: params.launchProfileId,
    projectId: params.projectId,
    userId: params.userId,
    eventType: params.eventType,
    eventDate: params.eventDate ?? new Date(),
    title: params.title,
    description: params.description ?? null,
    externalUrl: params.externalUrl ?? null,
    metadata: params.metadata,
  });
}

export async function listLaunchEvents(
  projectId: string,
  userId: string,
  limit = 200,
): Promise<LaunchEvent[]> {
  const db = getDb();
  return db
    .select()
    .from(launchEvents)
    .where(and(eq(launchEvents.projectId, projectId), eq(launchEvents.userId, userId)))
    .orderBy(desc(launchEvents.eventDate))
    .limit(limit);
}

/**
 * (Re)generate the timeline and checklist for the profile's launch type.
 *
 * Deterministic throughout: due dates come from the author's launch date
 * and time zone via the stage-offset table — AI plays no part. The
 * operation is additive and idempotent:
 *
 * - New template tasks are inserted with derived due dates.
 * - Existing incomplete template tasks get refreshed dates and copy.
 * - **Completed and skipped tasks are preserved exactly** — regeneration
 *   never erases the author's history.
 * - Template tasks no longer applicable to the (possibly new) launch
 *   type are marked `outdated_template = 1`, never deleted; tasks that
 *   apply again are un-marked.
 * - Custom (`source: "user"`) tasks are never touched.
 *
 * Returns the number of tasks inserted.
 */
export async function initializeTimeline(
  projectId: string,
  userId: string,
): Promise<{ inserted: number; updated: number; outdated: number } | null> {
  const profile = await findLaunchProfile(projectId, userId);
  if (!profile || !profile.launchType) return null;
  const db = getDb();

  const launchType = profile.launchType;
  const timezone = profile.launchTimezone || "UTC";
  const anchor =
    profile.targetLaunchDate ?? profile.launchWindowStart ?? profile.createdAt ?? new Date();
  const offsets = STAGE_OFFSETS[launchType];
  const definitions = taskDefinitionsForType(launchType);
  const definitionKeys = new Set(definitions.map((definition) => definition.key));

  const existing = await db
    .select()
    .from(launchTasks)
    .where(and(eq(launchTasks.launchProfileId, profile.id), eq(launchTasks.userId, userId)));
  const byKey = new Map(
    existing
      .filter((task) => task.templateKey !== null)
      .map((task) => [task.templateKey as string, task]),
  );

  let inserted = 0;
  let updated = 0;
  let outdated = 0;

  await db.transaction(async (tx) => {
    for (const [index, definition] of definitions.entries()) {
      const offset = offsets[definition.stage];
      const dueDate = offset === null ? null : dueDateFor(anchor, offset, timezone);
      const current = byKey.get(definition.key);
      if (!current) {
        await tx.insert(launchTasks).values({
          launchProfileId: profile.id,
          projectId,
          userId,
          templateKey: definition.key,
          section: definition.section,
          channel: definition.channel,
          title: definition.title,
          description: definition.description ?? null,
          requiredLevel: definition.requiredLevel,
          relativeDay: offset,
          dueDate,
          dependencyKeys: definition.dependencyKeys ?? [],
          sortOrder: index,
          source: "template",
        });
        inserted += 1;
        continue;
      }
      // Completed/skipped work is preserved exactly; only the
      // applicability flag is refreshed so it counts again.
      const preserveDates = current.status === "completed" || current.status === "skipped";
      await tx
        .update(launchTasks)
        .set({
          section: definition.section,
          channel: definition.channel,
          title: definition.title,
          description: definition.description ?? null,
          requiredLevel: definition.requiredLevel,
          relativeDay: offset,
          ...(preserveDates ? {} : { dueDate }),
          dependencyKeys: definition.dependencyKeys ?? [],
          sortOrder: index,
          outdatedTemplate: 0,
          updatedAt: new Date(),
        })
        .where(and(eq(launchTasks.id, current.id), eq(launchTasks.userId, userId)));
      updated += 1;
    }

    // Template tasks the new plan no longer includes: outdated, not deleted.
    for (const task of existing) {
      if (task.source !== "template" || !task.templateKey) continue;
      if (definitionKeys.has(task.templateKey)) continue;
      if (task.outdatedTemplate === 1) continue;
      await tx
        .update(launchTasks)
        .set({ outdatedTemplate: 1, updatedAt: new Date() })
        .where(and(eq(launchTasks.id, task.id), eq(launchTasks.userId, userId)));
      outdated += 1;
    }

    // Milestones follow the same additive rules.
    const milestoneDefinitions = milestoneDefinitionsForType(launchType);
    const milestoneKeys = new Set(milestoneDefinitions.map((definition) => definition.key));
    const existingMilestones = await tx
      .select()
      .from(launchMilestones)
      .where(
        and(
          eq(launchMilestones.launchProfileId, profile.id),
          eq(launchMilestones.userId, userId),
        ),
      );
    const milestonesByKey = new Map(
      existingMilestones.map((milestone) => [milestone.milestoneKey, milestone]),
    );
    for (const [index, definition] of LAUNCH_MILESTONE_DEFINITIONS.entries()) {
      if (!milestoneKeys.has(definition.key)) continue;
      const offset = offsets[definition.stage];
      const targetDate = offset === null ? null : dueDateFor(anchor, offset, timezone);
      const current = milestonesByKey.get(definition.key);
      if (!current) {
        await tx.insert(launchMilestones).values({
          launchProfileId: profile.id,
          projectId,
          userId,
          milestoneKey: definition.key,
          title: definition.title,
          targetDate,
          sortOrder: index,
        });
      } else if (current.status === "pending") {
        await tx
          .update(launchMilestones)
          .set({ targetDate, sortOrder: index, updatedAt: new Date() })
          .where(and(eq(launchMilestones.id, current.id), eq(launchMilestones.userId, userId)));
      }
    }

    await tx
      .update(launchProfiles)
      .set({
        timelineTemplateVersion: TIMELINE_TEMPLATE_VERSION,
        timelineGeneratedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(launchProfiles.id, profile.id), eq(launchProfiles.userId, userId)));
  });

  await recordLaunchEvent({
    launchProfileId: profile.id,
    projectId,
    userId,
    eventType: "timeline_generated",
    title: `Launch timeline generated (${launchType.replace(/_/g, "-")} plan)`,
    metadata: { inserted, updated, outdated, templateVersion: TIMELINE_TEMPLATE_VERSION },
  });

  return { inserted, updated, outdated };
}

/** Whether a task counts for the profile's currently selected channels. */
export function taskIsApplicable(task: LaunchTask, selectedChannels: string[]): boolean {
  if (task.outdatedTemplate === 1) return false;
  return task.channel === "all" || selectedChannels.includes(task.channel);
}

export interface DerivedLaunchState {
  profile: LaunchProfile | null;
  state: LaunchProgressState;
  /** 0–1 over the applicable weights of the selected journey. */
  completion: number;
  readyToLaunch: boolean;
  issues: LaunchIssue[];
  blockingFindingsCount: number;
  taskCounts: { total: number; applicable: number; completed: number; overdue: number };
  publishing: { readyForUpload: boolean; bookLive: boolean; listingVerified: boolean };
}

const EMPTY_DERIVED: Omit<DerivedLaunchState, "blockingFindingsCount" | "publishing"> = {
  profile: null,
  state: EMPTY_LAUNCH_PROGRESS,
  completion: 0,
  readyToLaunch: false,
  issues: [],
  taskCounts: { total: 0, applicable: 0, completed: 0, overdue: 0 },
};

/**
 * Derive every launch flag from stored rows — the single source the
 * launch pages, the dashboards, and the progress sync all read.
 *
 * `withIssues: false` skips assembling the warning list (the frequent
 * progress sync needs only the fractions), but — like the publishing
 * derivation it composes with — blocking counts and readiness are always
 * computed, on every call path.
 */
export async function deriveLaunchState(
  projectId: string,
  userId: string,
  options: {
    withIssues?: boolean;
    /** Reuse an already-derived publishing state to avoid duplicate queries. */
    publishing?: Awaited<ReturnType<typeof derivePublishingState>>;
  } = {},
): Promise<DerivedLaunchState> {
  const publishing =
    options.publishing ??
    (await derivePublishingState(projectId, userId, { withIssues: false }));
  const publishingFacts = {
    readyForUpload: publishing.readyForUpload,
    bookLive:
      publishing.profile?.publishingStatus === "live" ||
      publishing.state.listingVerified === true,
    listingVerified: publishing.state.listingVerified,
  };

  // The publishing derivation short-circuits (blocking count 0) when no
  // publishing profile exists yet — but a blocking manuscript finding must
  // gate the launch regardless, so count it directly in that case.
  let blockingFindingsCount = publishing.blockingFindingsCount;
  if (!publishing.profile) {
    const manuscript = await findManuscript(projectId, userId);
    blockingFindingsCount = manuscript
      ? (await countFindings(manuscript.id, userId)).blocking
      : 0;
  }

  const profile = await findLaunchProfile(projectId, userId);
  if (!profile) {
    return {
      ...EMPTY_DERIVED,
      blockingFindingsCount: blockingFindingsCount,
      publishing: publishingFacts,
    };
  }

  const db = getDb();
  const base = `/dashboard/projects/${projectId}`;
  const tasks = await db
    .select()
    .from(launchTasks)
    .where(and(eq(launchTasks.launchProfileId, profile.id), eq(launchTasks.userId, userId)));

  const selectedChannels = profile.selectedChannels ?? [];
  const applicable = tasks.filter((task) => taskIsApplicable(task, selectedChannels));
  const checklistInitialized = tasks.length > 0;

  const sectionRequired = (section: string) =>
    applicable.filter((task) => task.section === section && task.requiredLevel === "required");
  // A skipped required task never counts as complete — only "completed" does.
  const sectionReady = (section: string) =>
    checklistInitialized &&
    sectionRequired(section).every((task) => task.status === "completed");

  const [approvedEmail] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(emailMessages)
    .where(
      and(
        eq(emailMessages.projectId, projectId),
        eq(emailMessages.userId, userId),
        eq(emailMessages.isCurrent, 1),
        eq(emailMessages.status, "approved"),
      ),
    );
  const [approvedSocial] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.projectId, projectId),
        eq(socialPosts.userId, userId),
        eq(socialPosts.isCurrent, 1),
        eq(socialPosts.status, "approved"),
      ),
    );
  const [metricsRow] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(launchMetrics)
    .where(and(eq(launchMetrics.projectId, projectId), eq(launchMetrics.userId, userId)));
  const [retro] = await db
    .select()
    .from(launchRetrospectives)
    .where(
      and(
        eq(launchRetrospectives.projectId, projectId),
        eq(launchRetrospectives.userId, userId),
      ),
    )
    .limit(1);
  const [honestWorkflow] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(reviewRequestWorkflows)
    .where(
      and(
        eq(reviewRequestWorkflows.projectId, projectId),
        eq(reviewRequestWorkflows.userId, userId),
        eq(reviewRequestWorkflows.honestyAcknowledged, 1),
        sql`${reviewRequestWorkflows.requestText} <> ''`,
      ),
    );

  const emailApplicable = selectedChannels.includes("email");
  const socialApplicable = selectedChannels.includes("social");
  const reviewsApplicable = selectedChannels.includes("reviews");

  const state: LaunchProgressState = {
    strategySelected: Boolean(profile.launchType && profile.primaryGoal),
    timelineCreated: Boolean(profile.timelineGeneratedAt) && checklistInitialized,
    checklistInitialized,
    bookListingReady: sectionReady("book-listing"),
    assetsReady: sectionReady("assets"),
    emailApplicable,
    emailPrepared: emailApplicable && sectionReady("email") && (approvedEmail?.count ?? 0) > 0,
    socialApplicable,
    socialPrepared:
      socialApplicable && sectionReady("social") && (approvedSocial?.count ?? 0) > 0,
    // The launch-team *decision* applies to every launch; contact and copy
    // tasks in the section are channel-gated and drop out on their own.
    outreachApplicable: true,
    outreachPrepared: sectionReady("outreach"),
    reviewsApplicable,
    // Prepared = the reviews-channel required tasks are complete AND a
    // workflow exists whose author acknowledged the honest-review
    // standard with real request text.
    reviewWorkflowPrepared:
      reviewsApplicable &&
      checklistInitialized &&
      sectionRequiredReviewReady(applicable) &&
      (honestWorkflow?.count ?? 0) > 0,
    launchDayComplete: Boolean(profile.launchStartedAt) && sectionReady("launch-day"),
    postLaunchComplete: sectionReady("post-launch"),
    resultsRecorded: (metricsRow?.count ?? 0) > 0,
    retrospectiveCompleted: Boolean(
      profile.retrospectiveCompletedAt ?? retro?.completedAt ?? null,
    ),
  };

  const now = new Date();
  const overdue = applicable.filter(
    (task) =>
      task.dueDate !== null &&
      task.dueDate < now &&
      task.status !== "completed" &&
      task.status !== "skipped",
  ).length;

  const primaryLinkPresent = Boolean(
    profile.primarySalesUrl || publishing.profile?.liveListingUrl,
  );
  const launchDateOrEvergreen = Boolean(
    profile.targetLaunchDate || profile.launchType === "evergreen",
  );

  const readyToLaunch = isReadyToLaunch({
    state,
    blockingFindingsCount: blockingFindingsCount,
    primaryLinkPresent,
    launchDateOrEvergreen,
  });

  const issues: LaunchIssue[] = [];
  if (options.withIssues !== false) {
    if (blockingFindingsCount > 0) {
      issues.push({
        severity: "blocking",
        message: `${blockingFindingsCount} blocking manuscript issue${blockingFindingsCount === 1 ? "" : "s"} remain open.`,
        href: `${base}/manuscript/findings`,
      });
    }
    if (!publishing.state.finalExportSelected) {
      issues.push({
        severity: "warning",
        message: "No final export is selected for upload yet.",
        href: `${base}/publishing/files`,
      });
    }
    if (!publishing.state.metadataComplete) {
      issues.push({
        severity: "warning",
        message: "Book metadata is incomplete.",
        href: `${base}/publishing/metadata`,
      });
    }
    if (!publishing.state.descriptionApproved) {
      issues.push({
        severity: "warning",
        message: "No book description is approved yet.",
        href: `${base}/publishing/description`,
      });
    }
    if (!publishing.state.pricingReviewed) {
      issues.push({
        severity: "warning",
        message: "Pricing has not been reviewed.",
        href: `${base}/publishing/pricing`,
      });
    }
    if (!primaryLinkPresent) {
      issues.push({
        severity: "warning",
        message: "No sales or listing link is recorded yet.",
        href: `${base}/launch/strategy`,
      });
    }
    if (
      profile.targetLaunchDate &&
      profile.plannedPublicationDate &&
      profile.targetLaunchDate < profile.plannedPublicationDate
    ) {
      issues.push({
        severity: "warning",
        message: "The launch date is before the planned publication date.",
        href: `${base}/launch/strategy`,
      });
    }
    if (
      profile.targetLaunchDate &&
      profile.targetLaunchDate < now &&
      !profile.launchStartedAt &&
      profile.launchStatus !== "completed"
    ) {
      issues.push({
        severity: "warning",
        message: "The launch date is in the past.",
        href: `${base}/launch/strategy`,
      });
    }
    if (checklistInitialized && !state.assetsReady) {
      issues.push({
        severity: "warning",
        message: "Required launch assets are not ready yet.",
        href: `${base}/launch/assets`,
      });
    }
    if (overdue > 0) {
      issues.push({
        severity: "warning",
        message: `${overdue} launch task${overdue === 1 ? "" : "s"} overdue.`,
        href: `${base}/launch/calendar`,
      });
    }
  }

  return {
    profile,
    state,
    completion: calculateLaunchCompletion(state),
    readyToLaunch,
    issues,
    blockingFindingsCount: blockingFindingsCount,
    taskCounts: {
      total: tasks.length,
      applicable: applicable.length,
      completed: applicable.filter((task) => task.status === "completed").length,
      overdue,
    },
    publishing: publishingFacts,
  };
}

/** Required review-channel tasks (e.g. the honest-review request) complete. */
function sectionRequiredReviewReady(applicable: LaunchTask[]): boolean {
  return applicable
    .filter((task) => task.channel === "reviews" && task.requiredLevel === "required")
    .every((task) => task.status === "completed");
}
