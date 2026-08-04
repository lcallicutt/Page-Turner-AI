import type { LaunchType } from "@/db/schema";

/**
 * The launch timeline and checklist, as versioned data in code.
 *
 * Kept in code (like the KDP checklist definitions and the requirement
 * seeds) rather than a template table: templates change through code
 * review with a version bump, tasks seeded into `launch_tasks` record
 * which version produced them, and there is deliberately no admin UI.
 * The decision is documented in docs/launch-timelines.md.
 *
 * One template list serves both views: the *checklist* groups tasks by
 * section; the *timeline/calendar* places the same tasks by due date.
 * Each task carries:
 *
 * - `stage` — which phase of the runway it belongs to; the per-type
 *   stage → relative-day table turns stages into deterministic due
 *   dates (no AI involvement, ever).
 * - `channel` — "all" tasks always apply; "email"/"social"/"outreach"/
 *   "reviews" tasks apply only when the author selected that channel,
 *   and never block a launch that excluded them.
 * - `requiredLevel` — required items gate readiness; skipped required
 *   items never count as complete.
 *
 * Stages excluded for a launch type (countdown for evergreen, say) are
 * simply not seeded for it — and regeneration marks previously seeded,
 * now-inapplicable template tasks outdated rather than deleting them.
 */

export const TIMELINE_TEMPLATE_VERSION = "launch-timeline-v1";

export type LaunchStage =
  | "foundation"
  | "preparation"
  | "promotion"
  | "countdown"
  | "launch_day"
  | "follow_up"
  | "ongoing";

export type LaunchChannel = "all" | "email" | "social" | "outreach" | "reviews";

export interface LaunchTaskDefinition {
  key: string;
  section:
    | "strategy"
    | "book-listing"
    | "assets"
    | "email"
    | "social"
    | "outreach"
    | "launch-day"
    | "post-launch";
  channel: LaunchChannel;
  title: string;
  description?: string;
  requiredLevel: "required" | "recommended" | "optional" | "conditional";
  stage: LaunchStage;
  /** Template keys this task waits on. */
  dependencyKeys?: string[];
}

/**
 * Stage → relative day (offset from launch day; negative = before).
 * `null` means the stage does not exist for that launch type, and its
 * tasks are not seeded. Evergreen has no launch day: offsets are from
 * the plan's start date, and countdown/launch-day stages do not apply.
 */
export const STAGE_OFFSETS: Record<LaunchType, Record<LaunchStage, number | null>> = {
  "30_day": {
    foundation: -28,
    preparation: -18,
    promotion: -11,
    countdown: -5,
    launch_day: 0,
    follow_up: 3,
    ongoing: 14,
  },
  "14_day": {
    foundation: -13,
    preparation: -8,
    promotion: -5,
    countdown: -3,
    launch_day: 0,
    follow_up: 3,
    ongoing: 10,
  },
  "7_day": {
    foundation: -7,
    preparation: -4,
    promotion: -3,
    countdown: -2,
    launch_day: 0,
    follow_up: 2,
    ongoing: 5,
  },
  same_day: {
    foundation: 0,
    preparation: 0,
    promotion: 0,
    countdown: null,
    launch_day: 0,
    follow_up: 1,
    ongoing: 7,
  },
  evergreen: {
    foundation: 0,
    preparation: 5,
    promotion: 10,
    countdown: null,
    launch_day: null,
    follow_up: null,
    ongoing: 30,
  },
  // Custom launches seed the checklist core; the author owns the dates.
  custom: {
    foundation: null,
    preparation: null,
    promotion: null,
    countdown: null,
    launch_day: 0,
    follow_up: 2,
    ongoing: null,
  },
};

const d = (
  key: string,
  section: LaunchTaskDefinition["section"],
  channel: LaunchChannel,
  title: string,
  requiredLevel: LaunchTaskDefinition["requiredLevel"],
  stage: LaunchStage,
  description?: string,
  dependencyKeys?: string[],
): LaunchTaskDefinition => ({
  key,
  section,
  channel,
  title,
  requiredLevel,
  stage,
  description,
  dependencyKeys,
});

export const LAUNCH_TASK_DEFINITIONS: LaunchTaskDefinition[] = [
  // --- Section 1: Strategy ------------------------------------------------
  d("strategy.type", "strategy", "all", "Launch type selected", "required", "foundation"),
  d("strategy.goal", "strategy", "all", "Launch goal selected", "required", "foundation"),
  d(
    "strategy.date",
    "strategy",
    "all",
    "Launch date selected",
    "required",
    "foundation",
    "Evergreen launches record a start date instead.",
  ),
  d(
    "strategy.window",
    "strategy",
    "all",
    "Launch window reviewed",
    "recommended",
    "foundation",
  ),
  d(
    "strategy.link",
    "strategy",
    "all",
    "Primary link selected",
    "required",
    "foundation",
    "The sales page or retailer link everything points at.",
  ),
  d(
    "strategy.audience",
    "strategy",
    "all",
    "Audience plan reviewed",
    "recommended",
    "foundation",
  ),
  d(
    "strategy.budget",
    "strategy",
    "all",
    "Budget decision recorded",
    "recommended",
    "foundation",
    "Zero is a decision. Nothing here requires paid promotion.",
  ),
  d(
    "strategy.measures",
    "strategy",
    "all",
    "Success measures selected",
    "recommended",
    "foundation",
  ),

  // --- Section 2: Book and listing ---------------------------------------
  d(
    "listing.export",
    "book-listing",
    "all",
    "Final manuscript export selected",
    "required",
    "foundation",
  ),
  d("listing.cover", "book-listing", "all", "Cover approved", "required", "foundation"),
  d("listing.metadata", "book-listing", "all", "Metadata reviewed", "required", "foundation"),
  d(
    "listing.description",
    "book-listing",
    "all",
    "Description approved",
    "required",
    "foundation",
  ),
  d(
    "listing.keywords",
    "book-listing",
    "all",
    "Keywords reviewed",
    "recommended",
    "foundation",
  ),
  d(
    "listing.categories",
    "book-listing",
    "all",
    "Categories reviewed",
    "recommended",
    "foundation",
  ),
  d("listing.pricing", "book-listing", "all", "Pricing reviewed", "required", "preparation"),
  d(
    "listing.url",
    "book-listing",
    "all",
    "Listing URL recorded when available",
    "conditional",
    "preparation",
    "Applies once the book is live somewhere.",
  ),
  d(
    "listing.verified",
    "book-listing",
    "all",
    "Listing verified when live",
    "conditional",
    "launch_day",
    "Applies once the listing is live.",
  ),

  // --- Section 3: Launch assets ------------------------------------------
  d("assets.bio", "assets", "all", "Author bio ready", "required", "preparation"),
  d("assets.photo", "assets", "all", "Author photo ready", "recommended", "preparation"),
  d("assets.mockup", "assets", "all", "Book mockup ready", "optional", "preparation"),
  d(
    "assets.short-description",
    "assets",
    "all",
    "Short description ready",
    "required",
    "preparation",
  ),
  d(
    "assets.long-description",
    "assets",
    "all",
    "Long description ready",
    "recommended",
    "preparation",
  ),
  d(
    "assets.graphics",
    "assets",
    "all",
    "Quote or excerpt graphics ready",
    "optional",
    "promotion",
  ),
  d(
    "assets.cover-reveal",
    "assets",
    "social",
    "Cover-reveal asset ready",
    "conditional",
    "promotion",
    "Only if you run a cover reveal.",
  ),
  d(
    "assets.countdown",
    "assets",
    "social",
    "Countdown assets ready",
    "conditional",
    "countdown",
    "Only for launches with a countdown.",
  ),
  d("assets.launch-day", "assets", "all", "Launch-day asset ready", "recommended", "promotion"),
  d(
    "assets.link-tested",
    "assets",
    "all",
    "Sales or retailer link tested",
    "required",
    "countdown",
    "Open the link in a private window and check it lands where readers should.",
  ),

  // --- Section 4: Email campaign ------------------------------------------
  d("email.audience", "email", "email", "Audience identified", "required", "foundation"),
  d("email.campaign", "email", "email", "Campaign created", "required", "preparation"),
  d(
    "email.messages",
    "email",
    "email",
    "Messages drafted",
    "required",
    "preparation",
    "Seven for the full sequence; fewer for a compressed launch.",
    ["email.campaign"],
  ),
  d(
    "email.subjects",
    "email",
    "email",
    "Subject lines reviewed",
    "required",
    "promotion",
    undefined,
    ["email.messages"],
  ),
  d(
    "email.ctas",
    "email",
    "email",
    "Calls to action reviewed",
    "required",
    "promotion",
    undefined,
    ["email.messages"],
  ),
  d("email.links", "email", "email", "Links tested", "required", "countdown"),
  d(
    "email.approved",
    "email",
    "email",
    "Campaign approved",
    "required",
    "countdown",
    undefined,
    ["email.subjects", "email.ctas"],
  ),
  d(
    "email.platform",
    "email",
    "email",
    "Sending platform prepared externally",
    "required",
    "countdown",
    "Scheduled or loaded in your own email tool. Nothing sends from here.",
  ),

  // --- Section 5: Social campaign ------------------------------------------
  d("social.platforms", "social", "social", "Platforms selected", "required", "foundation"),
  d("social.campaign", "social", "social", "Campaign created", "required", "preparation"),
  d(
    "social.cover-reveal",
    "social",
    "social",
    "Cover reveal prepared",
    "conditional",
    "promotion",
    "Only if you run a cover reveal.",
  ),
  d(
    "social.countdown",
    "social",
    "social",
    "Countdown prepared",
    "conditional",
    "countdown",
    "Only for launches with a countdown.",
  ),
  d(
    "social.launch-post",
    "social",
    "social",
    "Launch-day post prepared",
    "required",
    "promotion",
  ),
  d(
    "social.education",
    "social",
    "social",
    "Educational posts prepared",
    "recommended",
    "promotion",
  ),
  d(
    "social.behind-scenes",
    "social",
    "social",
    "Behind-the-scenes post prepared",
    "optional",
    "promotion",
  ),
  d(
    "social.review-post",
    "social",
    "social",
    "Review-request post prepared",
    "recommended",
    "follow_up",
  ),
  d(
    "social.thank-you",
    "social",
    "social",
    "Post-launch thank-you prepared",
    "recommended",
    "follow_up",
  ),
  d(
    "social.schedule",
    "social",
    "social",
    "Scheduling plan reviewed externally",
    "required",
    "countdown",
    "Scheduled in your own tools. Nothing posts from here.",
  ),

  // --- Section 6: Launch team and outreach ---------------------------------
  d(
    "outreach.decision",
    "outreach",
    "all",
    "Launch-team decision recorded",
    "required",
    "foundation",
    "Choosing not to run a launch team is a completed decision.",
  ),
  d(
    "outreach.contacts",
    "outreach",
    "outreach",
    "Contact list reviewed",
    "required",
    "preparation",
  ),
  d(
    "outreach.consent",
    "outreach",
    "outreach",
    "Consent or relationship reviewed",
    "required",
    "preparation",
    "Only people you genuinely know or who asked to hear from you.",
  ),
  d("outreach.copy", "outreach", "outreach", "Outreach copy prepared", "required", "promotion"),
  d(
    "outreach.review-copies",
    "outreach",
    "outreach",
    "Review-copy process decided",
    "recommended",
    "promotion",
  ),
  d(
    "outreach.partners",
    "outreach",
    "outreach",
    "Partner outreach prepared",
    "optional",
    "promotion",
  ),
  d(
    "outreach.follow-up",
    "outreach",
    "outreach",
    "Follow-up schedule prepared",
    "recommended",
    "promotion",
  ),
  d(
    "outreach.thanks",
    "outreach",
    "outreach",
    "Thank-you message prepared",
    "recommended",
    "follow_up",
  ),

  // --- Section 7: Launch day -----------------------------------------------
  d("day.live", "launch-day", "all", "Listing confirmed live", "required", "launch_day"),
  d("day.link", "launch-day", "all", "Primary link tested", "required", "launch_day"),
  d("day.email", "launch-day", "email", "Email sent externally", "required", "launch_day"),
  d(
    "day.post",
    "launch-day",
    "social",
    "Launch post published externally",
    "required",
    "launch_day",
  ),
  d(
    "day.partners",
    "launch-day",
    "outreach",
    "Partner reminders sent externally",
    "recommended",
    "launch_day",
  ),
  d("day.monitor", "launch-day", "all", "Questions monitored", "recommended", "launch_day"),
  d("day.issues", "launch-day", "all", "Issues recorded", "recommended", "launch_day"),
  d(
    "day.metrics",
    "launch-day",
    "all",
    "Launch-day metrics recorded",
    "recommended",
    "launch_day",
  ),

  // --- Section 8: Post-launch ----------------------------------------------
  d(
    "post.thanks",
    "post-launch",
    "all",
    "Thank-you message prepared",
    "recommended",
    "follow_up",
  ),
  d(
    "post.review-request",
    "post-launch",
    "reviews",
    "Honest review request prepared",
    "required",
    "follow_up",
    "Neutral wording asking for an honest review — never a positive-only request.",
  ),
  d(
    "post.follow-up-email",
    "post-launch",
    "email",
    "Follow-up email prepared",
    "recommended",
    "follow_up",
  ),
  d(
    "post.follow-up-social",
    "post-launch",
    "social",
    "Follow-up social content prepared",
    "recommended",
    "follow_up",
  ),
  d(
    "post.results",
    "post-launch",
    "all",
    "Early results recorded",
    "required",
    "follow_up",
    "Manual entries from your own dashboards.",
  ),
  d(
    "post.listing-issues",
    "post-launch",
    "all",
    "Listing issues reviewed",
    "recommended",
    "follow_up",
  ),
  d(
    "post.ongoing",
    "post-launch",
    "all",
    "Ongoing promotion plan created",
    "recommended",
    "ongoing",
  ),
  d(
    "post.retrospective",
    "post-launch",
    "all",
    "Retrospective scheduled",
    "required",
    "ongoing",
  ),
];

/** Milestone definitions seeded alongside the tasks. All are editable. */
export interface LaunchMilestoneDefinition {
  key: string;
  title: string;
  stage: LaunchStage;
  /** Channel gate, like tasks. */
  channel: LaunchChannel;
}

export const LAUNCH_MILESTONE_DEFINITIONS: LaunchMilestoneDefinition[] = [
  { key: "strategy_approved", title: "Strategy approved", stage: "foundation", channel: "all" },
  { key: "cover_reveal", title: "Cover reveal", stage: "promotion", channel: "social" },
  {
    key: "launch_team_ready",
    title: "Launch team ready",
    stage: "promotion",
    channel: "outreach",
  },
  {
    key: "email_campaign_ready",
    title: "Email campaign ready",
    stage: "countdown",
    channel: "email",
  },
  {
    key: "social_campaign_ready",
    title: "Social campaign ready",
    stage: "countdown",
    channel: "social",
  },
  { key: "book_live", title: "Book live", stage: "launch_day", channel: "all" },
  { key: "launch_day", title: "Launch day", stage: "launch_day", channel: "all" },
  {
    key: "first_week_complete",
    title: "First week complete",
    stage: "follow_up",
    channel: "all",
  },
  {
    key: "review_follow_up",
    title: "Review follow-up",
    stage: "follow_up",
    channel: "reviews",
  },
  {
    key: "retrospective_complete",
    title: "Retrospective complete",
    stage: "ongoing",
    channel: "all",
  },
];

/** The task definitions that apply to a launch type (stage exists for it). */
export function taskDefinitionsForType(launchType: LaunchType): LaunchTaskDefinition[] {
  const offsets = STAGE_OFFSETS[launchType];
  if (launchType === "custom") {
    // Custom launches still seed the essential checklist core — every
    // section, minus stage-specific promotion extras with no stage.
    return LAUNCH_TASK_DEFINITIONS.filter((definition) =>
      ["launch_day", "follow_up"].includes(definition.stage)
        ? offsets[definition.stage] !== null
        : true,
    );
  }
  return LAUNCH_TASK_DEFINITIONS.filter((definition) => offsets[definition.stage] !== null);
}

export function milestoneDefinitionsForType(
  launchType: LaunchType,
): LaunchMilestoneDefinition[] {
  const offsets = STAGE_OFFSETS[launchType];
  return LAUNCH_MILESTONE_DEFINITIONS.filter(
    (definition) => offsets[definition.stage] !== null,
  );
}

/**
 * The concrete due date for a stage: the anchor's calendar date in the
 * launch time zone, plus the stage offset, at ~09:00 local time.
 * Deterministic — never AI-derived. DST transitions may shift the wall
 * time by an hour; the calendar date is what the planner relies on.
 */
export function dueDateFor(anchor: Date, dayOffset: number, timezone: string): Date {
  let zone = timezone;
  let parts: string;
  try {
    parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(anchor);
  } catch {
    zone = "UTC";
    parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(anchor);
  }
  const [year, month, day] = parts.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + dayOffset, 12, 0, 0));
  const localHour =
    Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "numeric",
        hour12: false,
      }).format(target),
    ) % 24;
  target.setUTCHours(target.getUTCHours() + (9 - localHour));
  return target;
}
