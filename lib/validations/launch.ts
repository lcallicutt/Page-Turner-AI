import { z } from "zod";
import { externalUrlSchema } from "./publishing";

/**
 * Validation for launch planning. External URLs reuse the established
 * https-only schema; open vocabularies (asset types, platforms, metric
 * types) are bounded slugs rather than enums so authors can add custom
 * kinds without a migration. Every payload is bounded; nothing here can
 * carry a credential, and no field accepts a completion total, progress
 * figure, or readiness value — those are derived server-side.
 */

const projectIdSchema = z.uuid("That project could not be found.");
const idSchema = z.uuid("That record could not be found.");
const slug = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[a-z0-9][a-z0-9_-]*$/i, "Use letters, numbers, dashes, and underscores.");

export const LAUNCH_LIMITS = {
  shortText: 200,
  mediumText: 600,
  longText: 2000,
  body: 20_000,
  url: 500,
} as const;

const shortText = z.string().trim().max(LAUNCH_LIMITS.shortText);
const mediumText = z.string().trim().max(LAUNCH_LIMITS.mediumText);
const longText = z.string().trim().max(LAUNCH_LIMITS.longText);
const isoDate = z.iso.datetime({ offset: true }).or(z.iso.date());

export const LAUNCH_CHANNELS = ["email", "social", "outreach", "reviews"] as const;

export const startLaunchPlanningSchema = z.object({ projectId: projectIdSchema });

export const saveLaunchStrategySchema = z.object({
  projectId: projectIdSchema,
  launchName: shortText.nullable().optional(),
  launchType: z.enum(["30_day", "14_day", "7_day", "same_day", "evergreen", "custom"]),
  primaryGoal: z.enum([
    "awareness",
    "sales",
    "email_list_growth",
    "reviews",
    "authority",
    "lead_generation",
    "community_growth",
    "client_acquisition",
    "custom",
  ]),
  secondaryGoals: z
    .array(
      z.enum([
        "awareness",
        "sales",
        "email_list_growth",
        "reviews",
        "authority",
        "lead_generation",
        "community_growth",
        "client_acquisition",
        "custom",
      ]),
    )
    .max(4)
    .default([]),
  selectedChannels: z.array(z.enum(LAUNCH_CHANNELS)).max(4).default([]),
  targetLaunchDate: isoDate.nullable().optional(),
  launchTimezone: z.string().trim().min(1).max(60).default("UTC"),
  plannedPublicationDate: isoDate.nullable().optional(),
  launchWindowStart: isoDate.nullable().optional(),
  launchWindowEnd: isoDate.nullable().optional(),
  primaryMarketplace: shortText.optional(),
  primarySalesUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  backupSalesUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  audienceSizeEstimate: z.number().int().min(0).max(100_000_000).nullable().optional(),
  budgetAmount: z.number().min(0).max(10_000_000).nullable().optional(),
  budgetCurrency: z.string().trim().length(3).default("USD"),
  strategyNotes: longText.nullable().optional(),
  /** Concurrency token: the updatedAt the form loaded, as ISO text. */
  baseUpdatedAt: z.string().nullable(),
});

export const initializeTimelineSchema = z.object({ projectId: projectIdSchema });

export const updateLaunchTaskSchema = z.object({
  taskId: idSchema,
  status: z
    .enum(["not_started", "in_progress", "completed", "skipped", "blocked", "needs_recheck"])
    .optional(),
  dueDate: isoDate.nullable().optional(),
  title: z.string().trim().min(1).max(LAUNCH_LIMITS.shortText).optional(),
  description: mediumText.nullable().optional(),
  assignedTo: shortText.nullable().optional(),
  evidenceUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  evidenceNote: mediumText.nullable().optional(),
  requiredLevel: z.enum(["required", "recommended", "optional", "conditional"]).optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

export const createLaunchTaskSchema = z.object({
  projectId: projectIdSchema,
  section: z.enum([
    "strategy",
    "book-listing",
    "assets",
    "email",
    "social",
    "outreach",
    "launch-day",
    "post-launch",
  ]),
  channel: z.enum(["all", ...LAUNCH_CHANNELS]).default("all"),
  title: z.string().trim().min(1).max(LAUNCH_LIMITS.shortText),
  description: mediumText.nullable().optional(),
  requiredLevel: z
    .enum(["required", "recommended", "optional", "conditional"])
    .default("optional"),
  dueDate: isoDate.nullable().optional(),
});

export const deleteLaunchTaskSchema = z.object({ taskId: idSchema });

export const updateMilestoneSchema = z.object({
  milestoneId: idSchema,
  status: z.enum(["pending", "completed", "skipped"]).optional(),
  targetDate: isoDate.nullable().optional(),
  actualDate: isoDate.nullable().optional(),
});

export const saveLaunchAssetSchema = z.object({
  projectId: projectIdSchema,
  assetId: idSchema.optional(),
  assetType: slug(60),
  title: z.string().trim().min(1).max(LAUNCH_LIMITS.shortText),
  description: mediumText.nullable().optional(),
  status: z
    .enum(["missing", "planned", "drafting", "ready", "approved", "outdated", "not_applicable"])
    .default("planned"),
  externalUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  format: shortText.nullable().optional(),
  platform: shortText.nullable().optional(),
  versionLabel: shortText.nullable().optional(),
  requiredFor: shortText.nullable().optional(),
  notes: longText.nullable().optional(),
});

export const createEmailCampaignSchema = z.object({
  projectId: projectIdSchema,
  name: z.string().trim().min(1).max(LAUNCH_LIMITS.shortText),
  campaignType: slug(60).default("seven_email_launch"),
  audienceSegment: mediumText.nullable().optional(),
  goal: mediumText.nullable().optional(),
  callToActionUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  /** Seed the seven-message sequence as template drafts. */
  seedSequence: z.boolean().default(true),
});

export const saveEmailMessageSchema = z.object({
  campaignId: idSchema,
  messageKey: slug(60),
  sequenceNumber: z.number().int().min(1).max(24),
  purpose: mediumText.nullable().optional(),
  subjectLine: shortText.nullable().optional(),
  previewText: shortText.nullable().optional(),
  /** Sanitized server-side through the shared rich-text allow-list. */
  bodyHtml: z.string().max(LAUNCH_LIMITS.body),
  callToActionText: shortText.nullable().optional(),
  callToActionUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  scheduledFor: isoDate.nullable().optional(),
});

export const emailMessageIdSchema = z.object({ messageId: idSchema });

export const setEmailMessageStatusSchema = z.object({
  messageId: idSchema,
  status: z.enum([
    "draft",
    "reviewed",
    "approved",
    "scheduled_externally",
    "sent_externally",
    "archived",
  ]),
});

export const createSocialCampaignSchema = z.object({
  projectId: projectIdSchema,
  name: z.string().trim().min(1).max(LAUNCH_LIMITS.shortText),
  campaignType: slug(60).default("launch_week"),
  selectedPlatforms: z.array(slug(40)).min(1).max(9),
  goal: mediumText.nullable().optional(),
  callToActionUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
});

export const saveSocialPostSchema = z.object({
  campaignId: idSchema,
  postKey: slug(60),
  platform: slug(40),
  contentType: slug(60).default("custom"),
  caption: z.string().trim().max(5000),
  headline: shortText.nullable().optional(),
  callToAction: shortText.nullable().optional(),
  hashtags: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
  visualDirection: mediumText.nullable().optional(),
  scheduledFor: isoDate.nullable().optional(),
});

export const socialPostIdSchema = z.object({ postId: idSchema });

export const setSocialPostStatusSchema = z.object({
  postId: idSchema,
  status: z.enum([
    "draft",
    "reviewed",
    "approved",
    "scheduled_externally",
    "posted_externally",
    "archived",
  ]),
});

export const saveLaunchContactSchema = z.object({
  projectId: projectIdSchema,
  contactId: idSchema.optional(),
  name: z.string().trim().min(1).max(120),
  organization: shortText.nullable().optional(),
  contactType: slug(60).default("launch_team"),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  socialHandle: shortText.nullable().optional(),
  relationship: mediumText.nullable().optional(),
  outreachStatus: z
    .enum([
      "not_contacted",
      "draft_ready",
      "contacted",
      "interested",
      "confirmed",
      "declined",
      "no_response",
      "completed",
      "archived",
    ])
    .default("not_contacted"),
  consentStatus: z
    .enum(["existing_relationship", "opted_in", "requested", "none_recorded"])
    .default("none_recorded"),
  lastContactedAt: isoDate.nullable().optional(),
  followUpAt: isoDate.nullable().optional(),
  notes: longText.nullable().optional(),
});

export const saveOutreachMessageSchema = z.object({
  projectId: projectIdSchema,
  launchContactId: idSchema.nullable().optional(),
  messageType: slug(60).default("custom"),
  subject: shortText.nullable().optional(),
  body: z.string().trim().min(1).max(LAUNCH_LIMITS.body),
});

export const saveReviewWorkflowSchema = z.object({
  projectId: projectIdSchema,
  workflowId: idSchema.optional(),
  workflowName: z.string().trim().min(1).max(LAUNCH_LIMITS.shortText),
  audience: mediumText.nullable().optional(),
  timing: mediumText.nullable().optional(),
  requestText: z.string().trim().max(LAUNCH_LIMITS.body),
  followUpText: z.string().trim().max(LAUNCH_LIMITS.body).nullable().optional(),
  thankYouText: z.string().trim().max(LAUNCH_LIMITS.longText).nullable().optional(),
  destinationUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  status: z.enum(["draft", "ready", "active", "completed", "archived"]).default("draft"),
  honestyAcknowledged: z.boolean().default(false),
});

export const recordLaunchMetricSchema = z.object({
  projectId: projectIdSchema,
  metricDate: isoDate,
  metricType: slug(60),
  metricValue: z.number().min(0).max(1_000_000_000),
  metricUnit: slug(30).default("count"),
  sourceUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  notes: mediumText.nullable().optional(),
});

export const saveRetrospectiveSchema = z.object({
  projectId: projectIdSchema,
  goalSummary: longText.nullable().optional(),
  wins: longText.nullable().optional(),
  challenges: longText.nullable().optional(),
  lessons: longText.nullable().optional(),
  bestChannel: shortText.nullable().optional(),
  bestContent: mediumText.nullable().optional(),
  audienceFeedback: longText.nullable().optional(),
  whatToRepeat: longText.nullable().optional(),
  whatToChange: longText.nullable().optional(),
  next30Days: longText.nullable().optional(),
  next90Days: longText.nullable().optional(),
  markComplete: z.boolean().default(false),
});

export const launchLifecycleSchema = z.object({
  projectId: projectIdSchema,
  event: z.enum(["book_live", "launch_started", "launch_day_completed", "launch_completed"]),
  externalUrl: externalUrlSchema
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
});

/** The AI route's body: one tool per request, everything bounded. */
export const launchAiSchema = z.object({
  projectId: projectIdSchema,
  tool: z.enum([
    "strategy",
    "email-campaign",
    "email-message",
    "email-revision",
    "subject-lines",
    "social-campaign",
    "social-post",
    "platform-adaptation",
    "cover-reveal",
    "outreach",
    "review-request",
    "retrospective",
  ]),
  campaignId: idSchema.optional(),
  messageId: idSchema.optional(),
  postId: idSchema.optional(),
  messageKey: slug(60).optional(),
  purpose: mediumText.optional(),
  audience: mediumText.optional(),
  instruction: mediumText.optional(),
  platform: slug(40).optional(),
  platforms: z.array(slug(40)).max(9).optional(),
  contentType: slug(60).optional(),
  contactType: slug(60).optional(),
  relationshipContext: mediumText.optional(),
  messageType: slug(60).optional(),
  timing: mediumText.optional(),
});

export type SaveLaunchStrategyInput = z.infer<typeof saveLaunchStrategySchema>;
export type LaunchAiInput = z.infer<typeof launchAiSchema>;
