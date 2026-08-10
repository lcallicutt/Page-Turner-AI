"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  emailCampaigns,
  emailMessages,
  launchAssets,
  launchContacts,
  launchMetrics,
  launchMilestones,
  launchProfiles,
  launchRetrospectives,
  launchTasks,
  outreachMessages,
  reviewRequestWorkflows,
  socialCampaigns,
  socialPosts,
} from "@/db/schema";
import { getCurrentUserId } from "@/lib/auth/current-user";
import { findOwnedProject } from "@/lib/db/projects";
import { syncProjectProgress } from "@/lib/db/progress";
import { recordManuscriptActivity } from "@/lib/manuscript/service";
import { richTextToPlainText, sanitizeRichText } from "@/lib/manuscript/rich-text";
import {
  deriveLaunchState,
  ensureLaunchProfile,
  findLaunchProfile,
  initializeTimeline,
  recordLaunchEvent,
} from "@/lib/launch/launch-service";
import { SEVEN_EMAIL_SEQUENCE } from "@/lib/launch/email-templates";
import { checkReviewRequestText } from "@/lib/launch/content-checks";
import {
  createEmailCampaignSchema,
  createLaunchTaskSchema,
  createSocialCampaignSchema,
  deleteLaunchTaskSchema,
  emailMessageIdSchema,
  initializeTimelineSchema,
  launchLifecycleSchema,
  recordLaunchMetricSchema,
  saveEmailMessageSchema,
  saveLaunchAssetSchema,
  saveLaunchContactSchema,
  saveLaunchStrategySchema,
  saveOutreachMessageSchema,
  saveRetrospectiveSchema,
  saveReviewWorkflowSchema,
  saveSocialPostSchema,
  setEmailMessageStatusSchema,
  setSocialPostStatusSchema,
  socialPostIdSchema,
  startLaunchPlanningSchema,
  updateLaunchTaskSchema,
  updateMilestoneSchema,
} from "@/lib/validations/launch";
import {
  failure,
  fromZodError,
  logSafely,
  success,
  GENERIC_ERROR,
  NOT_FOUND_ERROR,
  type ActionResult,
} from "./action-result";

/**
 * Server actions for launch planning.
 *
 * Every one derives the user from the session, validates its input, and
 * writes with the owner's id in the WHERE clause. Completion state,
 * launch status, and progress are never accepted from a client — actions
 * record what the author did; readiness is re-derived from rows by the
 * service layer. Nothing here sends email, posts to any platform, or
 * touches a retailer.
 */

const SIGN_IN = "You need to be signed in to do that.";

async function requireLaunch(projectId: string, userId: string) {
  const project = await findOwnedProject(projectId, userId);
  if (!project) return null;
  const profile = await findLaunchProfile(projectId, userId);
  if (!profile) return null;
  return { project, profile };
}

const launchPath = (projectId: string, page = "") =>
  `/dashboard/projects/${projectId}/launch${page}`;

const toDate = (value: string | null | undefined): Date | null =>
  value ? new Date(value) : null;

// ---------------------------------------------------------------------------
// Profile and strategy
// ---------------------------------------------------------------------------

export async function startLaunchPlanningAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = startLaunchPlanningSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const profile = await ensureLaunchProfile(parsed.data.projectId, userId);
    if (!profile) return failure(NOT_FOUND_ERROR);
    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "launch_planning_started",
      "Started launch planning",
    );
    await syncProjectProgress(parsed.data.projectId, userId);
    revalidatePath(launchPath(parsed.data.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.start", error);
    return failure(GENERIC_ERROR);
  }
}

export async function saveLaunchStrategyAction(
  input: unknown,
): Promise<ActionResult<{ updatedAt: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveLaunchStrategySchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, baseUpdatedAt, ...fields } = parsed.data;

    // Concurrency: the form carries the updatedAt it loaded. A newer save
    // from another tab rejects rather than being silently overwritten.
    if (baseUpdatedAt && loaded.profile.updatedAt.toISOString() !== baseUpdatedAt) {
      return failure(
        "This strategy was saved elsewhere since you opened it. Reload to see the newer version.",
      );
    }

    const firstStrategy = !loaded.profile.launchType;
    const dateChanged =
      (loaded.profile.targetLaunchDate?.toISOString() ?? null) !==
      (toDate(fields.targetLaunchDate)?.toISOString() ?? null);
    const updatedAt = new Date();

    await db
      .update(launchProfiles)
      .set({
        launchName: fields.launchName ?? null,
        launchType: fields.launchType,
        primaryGoal: fields.primaryGoal,
        secondaryGoals: fields.secondaryGoals,
        selectedChannels: fields.selectedChannels,
        targetLaunchDate: toDate(fields.targetLaunchDate),
        launchTimezone: fields.launchTimezone,
        plannedPublicationDate: toDate(fields.plannedPublicationDate),
        launchWindowStart: toDate(fields.launchWindowStart),
        launchWindowEnd: toDate(fields.launchWindowEnd),
        ...(fields.primaryMarketplace ? { primaryMarketplace: fields.primaryMarketplace } : {}),
        primarySalesUrl: fields.primarySalesUrl ?? null,
        backupSalesUrl: fields.backupSalesUrl ?? null,
        audienceSizeEstimate: fields.audienceSizeEstimate ?? null,
        budgetAmount: fields.budgetAmount != null ? String(fields.budgetAmount) : null,
        budgetCurrency: fields.budgetCurrency,
        strategyNotes: fields.strategyNotes ?? null,
        launchStatus:
          loaded.profile.launchStatus === "not_started"
            ? "planning"
            : loaded.profile.launchStatus,
        updatedAt,
      })
      .where(and(eq(launchProfiles.id, loaded.profile.id), eq(launchProfiles.userId, userId)));

    if (firstStrategy) {
      await recordLaunchEvent({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        eventType: "strategy_selected",
        title: `Launch strategy selected (${fields.launchType.replace(/_/g, "-")})`,
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_strategy_selected",
        `Selected a ${fields.launchType.replace(/_/g, "-")} launch strategy`,
      );
    }
    if (dateChanged && fields.targetLaunchDate) {
      await recordLaunchEvent({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        eventType: "launch_date_set",
        title: "Launch date set",
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_date_set",
        "Set the launch date",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/strategy"));
    revalidatePath(launchPath(projectId));
    return success({ updatedAt: updatedAt.toISOString() });
  } catch (error) {
    logSafely("launch.strategy", error);
    return failure(GENERIC_ERROR);
  }
}

export async function initializeTimelineAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = initializeTimelineSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    if (!loaded.profile.launchType) {
      return failure("Choose a launch strategy before generating the timeline.");
    }
    const result = await initializeTimeline(parsed.data.projectId, userId);
    if (!result) return failure(NOT_FOUND_ERROR);
    await recordManuscriptActivity(
      parsed.data.projectId,
      userId,
      "launch_timeline_generated",
      `Generated the launch timeline (${result.inserted} new task${result.inserted === 1 ? "" : "s"})`,
    );
    await syncProjectProgress(parsed.data.projectId, userId);
    revalidatePath(launchPath(parsed.data.projectId, "/timeline"));
    revalidatePath(launchPath(parsed.data.projectId, "/checklist"));
    revalidatePath(launchPath(parsed.data.projectId, "/calendar"));
    revalidatePath(launchPath(parsed.data.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.timeline", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Tasks and milestones
// ---------------------------------------------------------------------------

export async function updateLaunchTaskAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = updateLaunchTaskSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const { taskId, dueDate, status, ...rest } = parsed.data;
    const [task] = await db
      .update(launchTasks)
      .set({
        ...rest,
        ...(status !== undefined
          ? {
              status,
              completedAt: status === "completed" ? new Date() : null,
            }
          : {}),
        ...(dueDate !== undefined ? { dueDate: toDate(dueDate) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(launchTasks.id, taskId), eq(launchTasks.userId, userId)))
      .returning({
        projectId: launchTasks.projectId,
        title: launchTasks.title,
        section: launchTasks.section,
      });
    if (!task) return failure(NOT_FOUND_ERROR);

    if (status === "completed") {
      await recordManuscriptActivity(
        task.projectId,
        userId,
        "launch_task_completed",
        `Completed launch task: ${task.title}`,
      );
    }
    await syncProjectProgress(task.projectId, userId);
    revalidatePath(launchPath(task.projectId, "/checklist"));
    revalidatePath(launchPath(task.projectId, "/timeline"));
    revalidatePath(launchPath(task.projectId, "/calendar"));
    revalidatePath(launchPath(task.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.task", error);
    return failure(GENERIC_ERROR);
  }
}

export async function createLaunchTaskAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = createLaunchTaskSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, dueDate, ...fields } = parsed.data;
    await db.insert(launchTasks).values({
      launchProfileId: loaded.profile.id,
      projectId,
      userId,
      ...fields,
      dueDate: toDate(dueDate),
      source: "user",
      sortOrder: 10_000,
    });
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/checklist"));
    revalidatePath(launchPath(projectId, "/calendar"));
    return success(undefined);
  } catch (error) {
    logSafely("launch.task-create", error);
    return failure(GENERIC_ERROR);
  }
}

export async function deleteLaunchTaskAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = deleteLaunchTaskSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    // Only the author's own *custom* tasks can be deleted; template tasks
    // are skipped or outdated instead so history survives.
    const [task] = await db
      .delete(launchTasks)
      .where(
        and(
          eq(launchTasks.id, parsed.data.taskId),
          eq(launchTasks.userId, userId),
          eq(launchTasks.source, "user"),
        ),
      )
      .returning({ projectId: launchTasks.projectId });
    if (!task) return failure(NOT_FOUND_ERROR);
    await syncProjectProgress(task.projectId, userId);
    revalidatePath(launchPath(task.projectId, "/checklist"));
    revalidatePath(launchPath(task.projectId, "/calendar"));
    return success(undefined);
  } catch (error) {
    logSafely("launch.task-delete", error);
    return failure(GENERIC_ERROR);
  }
}

export async function updateMilestoneAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = updateMilestoneSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const { milestoneId, targetDate, actualDate, status } = parsed.data;
    const [milestone] = await db
      .update(launchMilestones)
      .set({
        ...(status !== undefined ? { status } : {}),
        ...(targetDate !== undefined ? { targetDate: toDate(targetDate) } : {}),
        ...(actualDate !== undefined ? { actualDate: toDate(actualDate) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(launchMilestones.id, milestoneId), eq(launchMilestones.userId, userId)))
      .returning({ projectId: launchMilestones.projectId, title: launchMilestones.title });
    if (!milestone) return failure(NOT_FOUND_ERROR);
    if (status === "completed") {
      await recordManuscriptActivity(
        milestone.projectId,
        userId,
        "launch_milestone_completed",
        `Reached launch milestone: ${milestone.title}`,
      );
    }
    await syncProjectProgress(milestone.projectId, userId);
    revalidatePath(launchPath(milestone.projectId, "/calendar"));
    revalidatePath(launchPath(milestone.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.milestone", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

export async function saveLaunchAssetAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveLaunchAssetSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, assetId, ...fields } = parsed.data;

    let approvedNow = false;
    if (assetId) {
      const [existing] = await db
        .select({ status: launchAssets.status })
        .from(launchAssets)
        .where(and(eq(launchAssets.id, assetId), eq(launchAssets.userId, userId)))
        .limit(1);
      if (!existing) return failure(NOT_FOUND_ERROR);
      approvedNow = fields.status === "approved" && existing.status !== "approved";
      await db
        .update(launchAssets)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(launchAssets.id, assetId), eq(launchAssets.userId, userId)));
    } else {
      approvedNow = fields.status === "approved";
      await db.insert(launchAssets).values({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        ...fields,
      });
    }

    if (approvedNow) {
      await recordLaunchEvent({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        eventType: "asset_approved",
        title: `Asset approved: ${fields.title}`,
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_asset_approved",
        `Approved launch asset: ${fields.title}`,
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/assets"));
    revalidatePath(launchPath(projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.asset", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Email campaigns
// ---------------------------------------------------------------------------

export async function createEmailCampaignAction(
  input: unknown,
): Promise<ActionResult<{ campaignId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = createEmailCampaignSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, seedSequence, ...fields } = parsed.data;

    const row = await db.transaction(async (tx) => {
      const [campaign] = await tx
        .insert(emailCampaigns)
        .values({
          launchProfileId: loaded.profile.id,
          projectId,
          userId,
          name: fields.name,
          campaignType: fields.campaignType,
          audienceSegment: fields.audienceSegment ?? null,
          goal: fields.goal ?? null,
          callToActionUrl: fields.callToActionUrl ?? null,
        })
        .returning({ id: emailCampaigns.id });

      if (seedSequence && fields.campaignType === "seven_email_launch") {
        for (const template of SEVEN_EMAIL_SEQUENCE) {
          const bodyHtml = sanitizeRichText(
            template.bodyStarter
              .split("\n\n")
              .map((part) => `<p>${part}</p>`)
              .join(""),
            20_000,
          );
          await tx.insert(emailMessages).values({
            emailCampaignId: campaign.id,
            projectId,
            userId,
            sequenceNumber: template.sequenceNumber,
            messageKey: template.messageKey,
            purpose: template.purpose,
            subjectLine: template.subjectStarter,
            bodyHtml,
            bodyPlainText: richTextToPlainText(bodyHtml),
            createdBy: "template",
          });
        }
      }
      return campaign;
    });

    await recordManuscriptActivity(
      projectId,
      userId,
      "email_campaign_created",
      `Created email campaign: ${fields.name}`,
    );
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/emails"));
    revalidatePath(launchPath(projectId));
    return success({ campaignId: row.id });
  } catch (error) {
    logSafely("launch.email-campaign", error);
    return failure(GENERIC_ERROR);
  }
}

/**
 * Save a new version of one email message. Versions are preserved: the
 * previous current version is superseded, never overwritten, and the new
 * version starts as a draft regardless of what it replaced.
 */
export async function saveEmailMessageAction(
  input: unknown,
): Promise<ActionResult<{ messageId: string; versionNumber: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveEmailMessageSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [campaign] = await db
      .select()
      .from(emailCampaigns)
      .where(
        and(eq(emailCampaigns.id, parsed.data.campaignId), eq(emailCampaigns.userId, userId)),
      )
      .limit(1);
    if (!campaign) return failure(NOT_FOUND_ERROR);

    const bodyHtml = sanitizeRichText(parsed.data.bodyHtml, 20_000);
    const bodyPlainText = richTextToPlainText(bodyHtml);

    const row = await db.transaction(async (tx) => {
      const [latest] = await tx
        .select({ versionNumber: emailMessages.versionNumber })
        .from(emailMessages)
        .where(
          and(
            eq(emailMessages.emailCampaignId, campaign.id),
            eq(emailMessages.userId, userId),
            eq(emailMessages.messageKey, parsed.data.messageKey),
          ),
        )
        .orderBy(desc(emailMessages.versionNumber))
        .limit(1)
        .for("update");
      await tx
        .update(emailMessages)
        .set({ isCurrent: 0, status: "superseded" })
        .where(
          and(
            eq(emailMessages.emailCampaignId, campaign.id),
            eq(emailMessages.userId, userId),
            eq(emailMessages.messageKey, parsed.data.messageKey),
            eq(emailMessages.isCurrent, 1),
          ),
        );
      const [inserted] = await tx
        .insert(emailMessages)
        .values({
          emailCampaignId: campaign.id,
          projectId: campaign.projectId,
          userId,
          sequenceNumber: parsed.data.sequenceNumber,
          messageKey: parsed.data.messageKey,
          purpose: parsed.data.purpose ?? null,
          subjectLine: parsed.data.subjectLine ?? null,
          previewText: parsed.data.previewText ?? null,
          bodyHtml,
          bodyPlainText,
          callToActionText: parsed.data.callToActionText ?? null,
          callToActionUrl: parsed.data.callToActionUrl ?? null,
          scheduledFor: toDate(parsed.data.scheduledFor),
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          status: "draft",
          createdBy: "user",
          isCurrent: 1,
        })
        .returning({ id: emailMessages.id, versionNumber: emailMessages.versionNumber });
      return inserted;
    });

    revalidatePath(launchPath(campaign.projectId, `/emails/${campaign.id}`));
    return success({ messageId: row.id, versionNumber: row.versionNumber });
  } catch (error) {
    logSafely("launch.email-save", error);
    return failure(GENERIC_ERROR);
  }
}

export async function approveEmailMessageAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = emailMessageIdSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [message] = await db
      .update(emailMessages)
      .set({ status: "approved", updatedAt: new Date() })
      .where(
        and(
          eq(emailMessages.id, parsed.data.messageId),
          eq(emailMessages.userId, userId),
          eq(emailMessages.isCurrent, 1),
        ),
      )
      .returning({
        projectId: emailMessages.projectId,
        campaignId: emailMessages.emailCampaignId,
        sequenceNumber: emailMessages.sequenceNumber,
      });
    if (!message) return failure(NOT_FOUND_ERROR);
    await recordManuscriptActivity(
      message.projectId,
      userId,
      "email_message_approved",
      `Approved launch email ${message.sequenceNumber}`,
    );
    await syncProjectProgress(message.projectId, userId);
    revalidatePath(launchPath(message.projectId, `/emails/${message.campaignId}`));
    revalidatePath(launchPath(message.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.email-approve", error);
    return failure(GENERIC_ERROR);
  }
}

export async function setEmailMessageStatusAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = setEmailMessageStatusSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [message] = await db
      .update(emailMessages)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(
        and(
          eq(emailMessages.id, parsed.data.messageId),
          eq(emailMessages.userId, userId),
          eq(emailMessages.isCurrent, 1),
        ),
      )
      .returning({
        projectId: emailMessages.projectId,
        campaignId: emailMessages.emailCampaignId,
      });
    if (!message) return failure(NOT_FOUND_ERROR);
    revalidatePath(launchPath(message.projectId, `/emails/${message.campaignId}`));
    return success(undefined);
  } catch (error) {
    logSafely("launch.email-status", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Social campaigns
// ---------------------------------------------------------------------------

export async function createSocialCampaignAction(
  input: unknown,
): Promise<ActionResult<{ campaignId: string }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = createSocialCampaignSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, ...fields } = parsed.data;
    const [campaign] = await db
      .insert(socialCampaigns)
      .values({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        name: fields.name,
        campaignType: fields.campaignType,
        selectedPlatforms: fields.selectedPlatforms,
        goal: fields.goal ?? null,
        callToActionUrl: fields.callToActionUrl ?? null,
      })
      .returning({ id: socialCampaigns.id });
    await recordManuscriptActivity(
      projectId,
      userId,
      "social_campaign_created",
      `Created social campaign: ${fields.name}`,
    );
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/social"));
    revalidatePath(launchPath(projectId));
    return success({ campaignId: campaign.id });
  } catch (error) {
    logSafely("launch.social-campaign", error);
    return failure(GENERIC_ERROR);
  }
}

/** Save a new version of one social post; the old version is superseded. */
export async function saveSocialPostAction(
  input: unknown,
): Promise<ActionResult<{ postId: string; versionNumber: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveSocialPostSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [campaign] = await db
      .select()
      .from(socialCampaigns)
      .where(
        and(eq(socialCampaigns.id, parsed.data.campaignId), eq(socialCampaigns.userId, userId)),
      )
      .limit(1);
    if (!campaign) return failure(NOT_FOUND_ERROR);

    // Captions are plain text; strip any markup through the shared
    // sanitizer's plain-text path so pasted HTML never persists.
    const caption = richTextToPlainText(sanitizeRichText(parsed.data.caption, 6000));

    const row = await db.transaction(async (tx) => {
      const [latest] = await tx
        .select({ versionNumber: socialPosts.versionNumber })
        .from(socialPosts)
        .where(
          and(
            eq(socialPosts.socialCampaignId, campaign.id),
            eq(socialPosts.userId, userId),
            eq(socialPosts.postKey, parsed.data.postKey),
            eq(socialPosts.platform, parsed.data.platform),
          ),
        )
        .orderBy(desc(socialPosts.versionNumber))
        .limit(1)
        .for("update");
      await tx
        .update(socialPosts)
        .set({ isCurrent: 0, status: "superseded" })
        .where(
          and(
            eq(socialPosts.socialCampaignId, campaign.id),
            eq(socialPosts.userId, userId),
            eq(socialPosts.postKey, parsed.data.postKey),
            eq(socialPosts.platform, parsed.data.platform),
            eq(socialPosts.isCurrent, 1),
          ),
        );
      const [inserted] = await tx
        .insert(socialPosts)
        .values({
          socialCampaignId: campaign.id,
          projectId: campaign.projectId,
          userId,
          postKey: parsed.data.postKey,
          platform: parsed.data.platform,
          contentType: parsed.data.contentType,
          caption,
          headline: parsed.data.headline ?? null,
          callToAction: parsed.data.callToAction ?? null,
          hashtags: parsed.data.hashtags,
          visualDirection: parsed.data.visualDirection ?? null,
          scheduledFor: toDate(parsed.data.scheduledFor),
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          status: "draft",
          createdBy: "user",
          isCurrent: 1,
        })
        .returning({ id: socialPosts.id, versionNumber: socialPosts.versionNumber });
      return inserted;
    });

    revalidatePath(launchPath(campaign.projectId, `/social/${campaign.id}`));
    return success({ postId: row.id, versionNumber: row.versionNumber });
  } catch (error) {
    logSafely("launch.social-save", error);
    return failure(GENERIC_ERROR);
  }
}

export async function approveSocialPostAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = socialPostIdSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    const [post] = await db
      .update(socialPosts)
      .set({ status: "approved", updatedAt: new Date() })
      .where(
        and(
          eq(socialPosts.id, parsed.data.postId),
          eq(socialPosts.userId, userId),
          eq(socialPosts.isCurrent, 1),
        ),
      )
      .returning({
        projectId: socialPosts.projectId,
        campaignId: socialPosts.socialCampaignId,
        platform: socialPosts.platform,
      });
    if (!post) return failure(NOT_FOUND_ERROR);
    await recordManuscriptActivity(
      post.projectId,
      userId,
      "social_post_approved",
      `Approved a ${post.platform} launch post`,
    );
    await syncProjectProgress(post.projectId, userId);
    revalidatePath(launchPath(post.projectId, `/social/${post.campaignId}`));
    revalidatePath(launchPath(post.projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.social-approve", error);
    return failure(GENERIC_ERROR);
  }
}

export async function setSocialPostStatusAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = setSocialPostStatusSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const db = getDb();
    // The shared content-status enum stores one "handled externally"
    // value; "posted externally" is its social-facing label.
    const status =
      parsed.data.status === "posted_externally" ? "sent_externally" : parsed.data.status;
    const [post] = await db
      .update(socialPosts)
      .set({ status, updatedAt: new Date() })
      .where(
        and(
          eq(socialPosts.id, parsed.data.postId),
          eq(socialPosts.userId, userId),
          eq(socialPosts.isCurrent, 1),
        ),
      )
      .returning({
        projectId: socialPosts.projectId,
        campaignId: socialPosts.socialCampaignId,
      });
    if (!post) return failure(NOT_FOUND_ERROR);
    revalidatePath(launchPath(post.projectId, `/social/${post.campaignId}`));
    return success(undefined);
  } catch (error) {
    logSafely("launch.social-status", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Contacts and outreach
// ---------------------------------------------------------------------------

export async function saveLaunchContactAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveLaunchContactSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, contactId, lastContactedAt, followUpAt, ...fields } = parsed.data;
    const values = {
      ...fields,
      lastContactedAt: toDate(lastContactedAt),
      followUpAt: toDate(followUpAt),
      updatedAt: new Date(),
    };
    let firstContact = false;
    if (contactId) {
      const [row] = await db
        .update(launchContacts)
        .set(values)
        .where(and(eq(launchContacts.id, contactId), eq(launchContacts.userId, userId)))
        .returning({ id: launchContacts.id });
      if (!row) return failure(NOT_FOUND_ERROR);
    } else {
      const existing = await db
        .select({ id: launchContacts.id })
        .from(launchContacts)
        .where(and(eq(launchContacts.projectId, projectId), eq(launchContacts.userId, userId)))
        .limit(1);
      firstContact = existing.length === 0;
      await db.insert(launchContacts).values({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        ...values,
      });
    }
    if (firstContact) {
      await recordLaunchEvent({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        eventType: "launch_team_started",
        title: "Launch-team tracking started",
      });
      // Activity carries no contact details — a deliberate redaction.
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_team_started",
        "Started building the launch team",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/launch-team"));
    return success(undefined);
  } catch (error) {
    logSafely("launch.contact", error);
    return failure(GENERIC_ERROR);
  }
}

/** Save a new version of an outreach draft; earlier versions are preserved. */
export async function saveOutreachMessageAction(
  input: unknown,
): Promise<ActionResult<{ outreachMessageId: string; versionNumber: number }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveOutreachMessageSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, launchContactId, messageType, subject } = parsed.data;

    if (launchContactId) {
      const [contact] = await db
        .select({ id: launchContacts.id })
        .from(launchContacts)
        .where(and(eq(launchContacts.id, launchContactId), eq(launchContacts.userId, userId)))
        .limit(1);
      if (!contact) return failure(NOT_FOUND_ERROR);
    }

    const body = richTextToPlainText(sanitizeRichText(parsed.data.body, 20_000));

    const row = await db.transaction(async (tx) => {
      const [latest] = await tx
        .select({ versionNumber: outreachMessages.versionNumber, id: outreachMessages.id })
        .from(outreachMessages)
        .where(
          and(
            eq(outreachMessages.launchProfileId, loaded.profile.id),
            eq(outreachMessages.userId, userId),
            eq(outreachMessages.messageType, messageType),
            launchContactId
              ? eq(outreachMessages.launchContactId, launchContactId)
              : sqlIsNullContact(),
          ),
        )
        .orderBy(desc(outreachMessages.versionNumber))
        .limit(1)
        .for("update");
      if (latest) {
        await tx
          .update(outreachMessages)
          .set({ isCurrent: 0, status: "superseded" })
          .where(and(eq(outreachMessages.id, latest.id), eq(outreachMessages.userId, userId)));
      }
      const [inserted] = await tx
        .insert(outreachMessages)
        .values({
          launchProfileId: loaded.profile.id,
          projectId,
          userId,
          launchContactId: launchContactId ?? null,
          messageType,
          subject: subject ?? null,
          body,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          status: "draft",
          createdBy: "user",
          isCurrent: 1,
        })
        .returning({
          id: outreachMessages.id,
          versionNumber: outreachMessages.versionNumber,
        });
      return inserted;
    });

    await recordManuscriptActivity(
      projectId,
      userId,
      "launch_outreach_prepared",
      "Prepared an outreach draft",
    );
    revalidatePath(launchPath(projectId, "/launch-team"));
    return success({ outreachMessageId: row.id, versionNumber: row.versionNumber });
  } catch (error) {
    logSafely("launch.outreach", error);
    return failure(GENERIC_ERROR);
  }
}

// A stable "is null" expression for the contactless outreach variant.
function sqlIsNullContact() {
  return isNull(outreachMessages.launchContactId);
}

// ---------------------------------------------------------------------------
// Honest review workflow
// ---------------------------------------------------------------------------

export async function saveReviewWorkflowAction(
  input: unknown,
): Promise<ActionResult<{ workflowId: string; flags: { code: string; message: string }[] }>> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveReviewWorkflowSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, workflowId, honestyAcknowledged, status, ...fields } = parsed.data;

    // Deterministic risk check — flags are returned and shown, the text
    // is saved as the author wrote it. Marking the workflow ready (or
    // beyond) requires the honesty acknowledgment.
    const flags = [
      ...checkReviewRequestText(fields.requestText),
      ...(fields.followUpText ? checkReviewRequestText(fields.followUpText) : []),
    ];
    if ((status === "ready" || status === "active") && !honestyAcknowledged) {
      return failure(
        "Acknowledge the honest-review standard before marking this workflow ready.",
      );
    }

    const values = {
      ...fields,
      followUpText: fields.followUpText ?? null,
      thankYouText: fields.thankYouText ?? null,
      destinationUrl: fields.destinationUrl ?? null,
      status,
      honestyAcknowledged: honestyAcknowledged ? 1 : 0,
      updatedAt: new Date(),
    };

    let id: string;
    if (workflowId) {
      const [row] = await db
        .update(reviewRequestWorkflows)
        .set(values)
        .where(
          and(
            eq(reviewRequestWorkflows.id, workflowId),
            eq(reviewRequestWorkflows.userId, userId),
          ),
        )
        .returning({ id: reviewRequestWorkflows.id });
      if (!row) return failure(NOT_FOUND_ERROR);
      id = row.id;
    } else {
      const [row] = await db
        .insert(reviewRequestWorkflows)
        .values({
          launchProfileId: loaded.profile.id,
          projectId,
          userId,
          ...values,
        })
        .returning({ id: reviewRequestWorkflows.id });
      id = row.id;
    }

    if (status === "ready") {
      await recordLaunchEvent({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        eventType: "review_request_started",
        title: "Honest review workflow ready",
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "review_workflow_approved",
        "Prepared the honest review workflow",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/reviews"));
    revalidatePath(launchPath(projectId));
    return success({ workflowId: id, flags });
  } catch (error) {
    logSafely("launch.review-workflow", error);
    return failure(GENERIC_ERROR);
  }
}

// ---------------------------------------------------------------------------
// Metrics, retrospective, lifecycle
// ---------------------------------------------------------------------------

export async function recordLaunchMetricAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = recordLaunchMetricSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, metricDate, metricValue, sourceUrl, ...fields } = parsed.data;
    const [existingCount] = await db
      .select({ id: launchMetrics.id })
      .from(launchMetrics)
      .where(and(eq(launchMetrics.projectId, projectId), eq(launchMetrics.userId, userId)))
      .limit(1);
    await db.insert(launchMetrics).values({
      launchProfileId: loaded.profile.id,
      projectId,
      userId,
      metricDate: new Date(metricDate),
      metricValue: String(metricValue),
      sourceUrl: sourceUrl ?? null,
      // Always manual — the schema has no other source in Phase 7.
      source: "manual",
      ...fields,
    });
    if (!existingCount) {
      await recordLaunchEvent({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        eventType: "results_recorded",
        title: "First launch results recorded",
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_results_recorded",
        "Recorded launch results",
      );
    }
    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId, "/results"));
    revalidatePath(launchPath(projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.metric", error);
    return failure(GENERIC_ERROR);
  }
}

export async function saveRetrospectiveAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = saveRetrospectiveSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, markComplete, ...fields } = parsed.data;

    const [existing] = await db
      .select({ id: launchRetrospectives.id, completedAt: launchRetrospectives.completedAt })
      .from(launchRetrospectives)
      .where(
        and(
          eq(launchRetrospectives.projectId, projectId),
          eq(launchRetrospectives.userId, userId),
        ),
      )
      .limit(1);

    const completedAt = markComplete ? new Date() : (existing?.completedAt ?? null);
    if (existing) {
      await db
        .update(launchRetrospectives)
        .set({ ...fields, completedAt, updatedAt: new Date() })
        .where(
          and(
            eq(launchRetrospectives.id, existing.id),
            eq(launchRetrospectives.userId, userId),
          ),
        );
    } else {
      await db.insert(launchRetrospectives).values({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        ...fields,
        completedAt,
      });
    }

    const firstCompletion = markComplete && !existing?.completedAt;
    if (firstCompletion) {
      await db
        .update(launchProfiles)
        .set({ retrospectiveCompletedAt: new Date(), updatedAt: new Date() })
        .where(
          and(eq(launchProfiles.id, loaded.profile.id), eq(launchProfiles.userId, userId)),
        );
      await recordLaunchEvent({
        launchProfileId: loaded.profile.id,
        projectId,
        userId,
        eventType: "retrospective_completed",
        title: "Launch retrospective completed",
      });
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_retrospective_completed",
        "Completed the launch retrospective",
      );
    }
    await syncProjectProgress(projectId, userId);

    // The journey milestone: recorded once, when the selected journey
    // reaches 100% — derived server-side, never from a client total.
    if (firstCompletion) {
      const derived = await deriveLaunchState(projectId, userId, { withIssues: false });
      if (derived.completion >= 1) {
        await recordManuscriptActivity(
          projectId,
          userId,
          "project_journey_completed",
          "Completed the full PageTurner journey",
        );
      }
    }
    revalidatePath(launchPath(projectId, "/retrospective"));
    revalidatePath(launchPath(projectId));
    return success(undefined);
  } catch (error) {
    logSafely("launch.retrospective", error);
    return failure(GENERIC_ERROR);
  }
}

export async function recordLaunchLifecycleAction(input: unknown): Promise<ActionResult> {
  const userId = await getCurrentUserId();
  if (!userId) return failure(SIGN_IN);
  const parsed = launchLifecycleSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const loaded = await requireLaunch(parsed.data.projectId, userId);
    if (!loaded) return failure(NOT_FOUND_ERROR);
    const db = getDb();
    const { projectId, event, externalUrl } = parsed.data;
    const now = new Date();

    if (event === "launch_started") {
      await db
        .update(launchProfiles)
        .set({ launchStatus: "active", launchStartedAt: now, updatedAt: now })
        .where(
          and(eq(launchProfiles.id, loaded.profile.id), eq(launchProfiles.userId, userId)),
        );
      await recordManuscriptActivity(projectId, userId, "launch_started", "Started the launch");
    } else if (event === "launch_day_completed") {
      await db
        .update(launchProfiles)
        .set({ launchStatus: "post_launch", updatedAt: now })
        .where(
          and(eq(launchProfiles.id, loaded.profile.id), eq(launchProfiles.userId, userId)),
        );
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_day_completed",
        "Completed launch day",
      );
    } else if (event === "launch_completed") {
      await db
        .update(launchProfiles)
        .set({ launchStatus: "completed", launchCompletedAt: now, updatedAt: now })
        .where(
          and(eq(launchProfiles.id, loaded.profile.id), eq(launchProfiles.userId, userId)),
        );
      await recordManuscriptActivity(
        projectId,
        userId,
        "launch_completed",
        "Completed the launch",
      );
    }

    const titles: Record<typeof event, string> = {
      book_live: "Book recorded live",
      launch_started: "Launch started",
      launch_day_completed: "Launch day completed",
      launch_completed: "Launch completed",
    };
    await recordLaunchEvent({
      launchProfileId: loaded.profile.id,
      projectId,
      userId,
      eventType: event,
      title: titles[event],
      externalUrl: externalUrl ?? null,
    });

    await syncProjectProgress(projectId, userId);
    revalidatePath(launchPath(projectId));
    revalidatePath(launchPath(projectId, "/history"));
    return success(undefined);
  } catch (error) {
    logSafely("launch.lifecycle", error);
    return failure(GENERIC_ERROR);
  }
}
