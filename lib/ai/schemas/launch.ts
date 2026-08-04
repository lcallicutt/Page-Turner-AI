import { z } from "zod";

/**
 * Structured output for launch planning and marketing.
 *
 * Same design rule as the publishing schemas: every schema gives the
 * model somewhere to put its doubts (`assumptions`, `risk_flags`,
 * `missing_information`) and nowhere to put fabrications. There is no
 * field for sales figures, reach, open rates, reviews, rankings, or
 * partnerships — a model that wanted to invent performance data has no
 * slot for it.
 *
 * AI output is always a draft. Nothing here approves content, completes
 * a task, changes launch status, or sends anything.
 */

const bounded = (max: number) => z.string().trim().min(1).max(max);
const optionalBounded = (max: number) => z.string().trim().max(max);

// --- Launch strategy ------------------------------------------------------

export const launchStrategySchema = z.object({
  recommended_launch_type: z.enum([
    "30_day",
    "14_day",
    "7_day",
    "same_day",
    "evergreen",
    "custom",
  ]),
  rationale: bounded(1200).describe(
    "Why this runway fits the author's stated time, audience, and assets. Grounded only in what they said.",
  ),
  primary_goal: bounded(120),
  secondary_goals: z.array(bounded(120)).max(4),
  suggested_channels: z
    .array(z.enum(["email", "social", "outreach", "reviews"]))
    .min(1)
    .max(4)
    .describe("Only channels the author's situation supports. Never all of them by default."),
  essential_assets: z.array(bounded(200)).min(1).max(10),
  optional_assets: z.array(bounded(200)).max(10),
  risks: z
    .array(bounded(300))
    .max(6)
    .describe("Honest risks — never guarantees framed as risks."),
  assumptions: z.array(bounded(300)).max(6),
  first_five_actions: z.array(bounded(300)).min(3).max(5),
});

// --- Email ---------------------------------------------------------------

export const emailDraftSchema = z.object({
  purpose: bounded(300),
  subject_line_options: z.array(bounded(120)).min(2).max(5),
  preview_text: bounded(160),
  body: bounded(6000).describe(
    "The email body in plain paragraphs separated by blank lines. No HTML. Placeholders for anything the author must supply are written as [AUTHOR: ...].",
  ),
  call_to_action: bounded(200),
  timing_guidance: optionalBounded(300).describe(
    "When in the launch this message typically lands — guidance, not a schedule.",
  ),
});

export const emailCampaignOutputSchema = z.object({
  campaign_name: bounded(120),
  audience: bounded(300),
  campaign_goal: bounded(300),
  messages: z.array(
    emailDraftSchema.extend({
      sequence_number: z.number().int().min(1).max(12),
    }),
  ),
  assumptions: z.array(bounded(300)).max(8),
  unsupported_claim_warnings: z
    .array(bounded(300))
    .max(8)
    .describe("Anything the author must verify or personalize before sending."),
});

export const emailMessageOutputSchema = emailDraftSchema.extend({
  assumptions: z.array(bounded(300)).max(6),
  unsupported_claim_warnings: z.array(bounded(300)).max(6),
});

export const subjectLinesSchema = z.object({
  options: z
    .array(
      z.object({
        style: z.enum([
          "curiosity",
          "benefit",
          "announcement",
          "question",
          "story",
          "date_urgency",
          "personal",
          "educational",
        ]),
        subject_line: bounded(120),
        preview_text: optionalBounded(160),
      }),
    )
    .min(4)
    .max(10),
  warnings: z
    .array(bounded(300))
    .max(6)
    .describe("Anything that could read as misleading and should be reviewed."),
  assumptions: z.array(bounded(300)).max(4),
});

// --- Social --------------------------------------------------------------

export const socialPostDraftSchema = z.object({
  post_key: bounded(60),
  content_type: bounded(60),
  platform: bounded(40),
  headline: optionalBounded(200),
  caption: bounded(3000).describe(
    "Platform-appropriate caption. Genuinely different per platform — never the same text with the platform renamed.",
  ),
  call_to_action: bounded(200),
  visual_direction: optionalBounded(500).describe(
    "What the accompanying visual should show — direction for the author, not a generated image.",
  ),
  hashtag_suggestions: z
    .array(bounded(60))
    .max(12)
    .describe("Suggestions only. No reach or discoverability claims."),
  timing_guidance: optionalBounded(300),
});

export const socialCampaignOutputSchema = z.object({
  campaign_name: bounded(120),
  campaign_goal: bounded(300),
  selected_platforms: z.array(bounded(40)).min(1).max(9),
  posts: z.array(socialPostDraftSchema),
  assumptions: z.array(bounded(300)).max(8),
  verification_notes: z
    .array(bounded(300))
    .max(6)
    .describe("Anything the author must confirm before posting (links, dates, claims)."),
});

export const socialPostOutputSchema = socialPostDraftSchema.extend({
  assumptions: z.array(bounded(300)).max(6),
});

// --- Cover reveal ---------------------------------------------------------

export const coverRevealOutputSchema = z.object({
  reveal_headline: bounded(200),
  reveal_caption: bounded(2000),
  email_subject: bounded(120),
  email_body: bounded(4000),
  platform_variants: z
    .array(z.object({ platform: bounded(40), caption: bounded(2000) }))
    .min(1)
    .max(6),
  call_to_action: bounded(200),
  assumptions: z.array(bounded(300)).max(6),
});

// --- Outreach -------------------------------------------------------------

export const outreachOutputSchema = z.object({
  message_type: bounded(60),
  subject: bounded(150),
  body: bounded(4000).describe(
    "A personal, honest message. Never fabricated familiarity; anything the author must personalize is written as [AUTHOR: ...].",
  ),
  follow_up: optionalBounded(2000),
  ethical_notes: z
    .array(bounded(300))
    .max(6)
    .describe("Boundaries that apply to this message (honest review only, no compensation…)."),
  assumptions: z.array(bounded(300)).max(6),
});

// --- Honest review request ------------------------------------------------

export const reviewRequestOutputSchema = z.object({
  request_text: bounded(2000).describe("Neutral wording asking for an honest review."),
  follow_up_text: bounded(2000),
  thank_you_text: bounded(1000),
  risk_flags: z
    .array(bounded(300))
    .max(6)
    .describe("Anything in the author's inputs that could cross review-policy lines."),
  honesty_confirmation: bounded(300).describe(
    "One sentence confirming the request asks for honest feedback with no conditions or rewards.",
  ),
});

// --- Retrospective --------------------------------------------------------

export const retrospectiveOutputSchema = z.object({
  summary: bounded(2000).describe("A summary of what the author recorded — nothing invented."),
  wins: z.array(bounded(300)).max(8),
  challenges: z.array(bounded(300)).max(8),
  lessons: z.array(bounded(300)).max(8),
  repeat: z.array(bounded(300)).max(6),
  change: z.array(bounded(300)).max(6),
  next_30_days: bounded(1500),
  next_90_days: bounded(1500),
  missing_information: z
    .array(bounded(300))
    .max(8)
    .describe("What the author did not record and would need for a fuller review."),
  assumptions: z.array(bounded(300)).max(6),
});
