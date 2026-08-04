import { INJECTION_GUARDRAIL, joinBlocks, userDataBlock } from "../safety";

/**
 * Versioned prompts for launch planning and marketing.
 *
 * Delimiter discipline as everywhere else: system text carries the
 * rules, author material travels only inside <user_data> blocks in the
 * user turn, and the guardrail tells the model nothing inside those
 * blocks is an instruction. Launch copy is where a model most wants to
 * invent momentum — sales, reviews, scarcity — so the honesty rules are
 * the longest in the product.
 *
 * Contacts are deliberately absent: outreach prompts receive at most a
 * contact *type* and the relationship in the author's words, never a
 * name, email, or handle.
 */

export const LAUNCH_PROMPT_VERSIONS = {
  "launch-strategy": "launch-strategy-v1",
  "launch-email-campaign": "launch-email-campaign-v1",
  "launch-email-message": "launch-email-message-v1",
  "launch-email-revision": "launch-email-revision-v1",
  "launch-subject-lines": "launch-subject-lines-v1",
  "launch-social-campaign": "launch-social-campaign-v1",
  "launch-social-post": "launch-social-post-v1",
  "launch-platform-adaptation": "launch-platform-adaptation-v1",
  "launch-cover-reveal": "launch-cover-reveal-v1",
  "launch-outreach": "launch-outreach-v1",
  "launch-review-request": "launch-review-request-v1",
  "launch-retrospective": "launch-retrospective-v1",
} as const;

export type LaunchPromptKind = keyof typeof LAUNCH_PROMPT_VERSIONS;

const LAUNCH_HONESTY_RULES = [
  "Never invent sales, revenue, rankings, bestseller status, reviews, testimonials, awards, press coverage, podcast appearances, influencer support, launch-team size, audience size, email-list size, open rates, click rates, social reach, conversion rates, or customer outcomes.",
  "Never invent scarcity, deadlines, or discounts. Urgency may reference only a real date the author provided.",
  "Never invent credentials or partnerships. Author facts come only from the provided inputs; when a fact is missing, write a clearly labeled placeholder like [AUTHOR: your result here] instead of a plausible-looking claim.",
  "Never guarantee reach, deliverability, discoverability, sales, or any outcome.",
  "Review requests always ask for an honest review — never a positive one, never conditioned on satisfaction, never rewarded.",
  "You draft; the author decides. Nothing you produce is approved, scheduled, sent, or posted by anyone but the author, in their own tools.",
].join(" ");

/** Shared book/audience context most launch prompts receive. */
export interface LaunchBookContext {
  bookTitle: string;
  subtitle: string | null;
  bookPromise: string | null;
  readerDescription: string | null;
  authorBio: string | null;
  launchGoal: string | null;
  launchDateLabel: string | null;
  salesUrlPresent: boolean;
}

function bookBlocks(context: LaunchBookContext): string[] {
  return [
    userDataBlock("book title", context.bookTitle),
    userDataBlock("subtitle", context.subtitle),
    userDataBlock("core promise", context.bookPromise),
    userDataBlock("reader", context.readerDescription),
    userDataBlock("author bio, as written by the author", context.authorBio),
    userDataBlock("launch goal", context.launchGoal),
    userDataBlock("launch date", context.launchDateLabel),
    userDataBlock(
      "sales link status",
      context.salesUrlPresent
        ? "The author has a link; refer to it as [LINK]."
        : "No link yet; write [AUTHOR: add link] where one belongs.",
    ),
  ];
}

export function buildLaunchStrategyPrompt(
  context: LaunchBookContext & {
    availableTimePerWeek: string | null;
    audienceSizeEstimate: string | null;
    channelsConsidered: string | null;
  },
): { system: string; user: string } {
  const system = joinBlocks([
    "You recommend a book-launch strategy for a nonfiction author, matched to the time, audience, and assets they actually described.",
    "A small audience, no launch team, no budget, and no social presence are all valid situations — recommend the smallest launch that serves the goal rather than the biggest one imaginable.",
    "Recommendations are suggestions with rationale, never promises of outcome. The author's saved strategy is theirs; you propose, you do not overwrite.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("time available per week", context.availableTimePerWeek),
    userDataBlock("audience size, as estimated by the author", context.audienceSizeEstimate),
    userDataBlock("channels the author is considering", context.channelsConsidered),
    "Recommend a launch type, goals, channels, essential and optional assets, honest risks, and the first five actions.",
  ]);
  return { system, user };
}

export function buildEmailCampaignPrompt(
  context: LaunchBookContext & { audience: string | null; messageCount: number },
): { system: string; user: string } {
  const system = joinBlocks([
    "You draft a book-launch email sequence: the problem, the author's story, what the reader will learn, the reveal, the launch announcement, reader questions, and an honest follow-up.",
    "Plain paragraphs separated by blank lines. No HTML. Warm, specific, and honest — these read like one person writing to people who chose to hear from them.",
    "Every message ends with one clear call to action. Where a fact is the author's to supply, write [AUTHOR: ...].",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("audience for this campaign", context.audience),
    `Draft ${context.messageCount} messages in sequence.`,
  ]);
  return { system, user };
}

export function buildEmailMessagePrompt(
  context: LaunchBookContext & {
    purpose: string;
    audience: string | null;
    currentDraft?: string;
    revisionInstruction?: string;
  },
): { system: string; user: string } {
  const revising = Boolean(context.currentDraft);
  const system = joinBlocks([
    revising
      ? "You revise one launch email the author drafted, applying their instruction while keeping their voice and their facts."
      : "You draft one launch email for the stated purpose.",
    "Plain paragraphs, no HTML, one call to action, placeholders as [AUTHOR: ...] for anything only the author knows.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("message purpose", context.purpose),
    userDataBlock("audience", context.audience),
    userDataBlock("current draft", context.currentDraft ?? null),
    userDataBlock("revision instruction", context.revisionInstruction ?? null),
  ]);
  return { system, user };
}

export function buildSubjectLinesPrompt(
  context: LaunchBookContext & { messagePurpose: string; bodyExcerpt: string | null },
): { system: string; user: string } {
  const system = joinBlocks([
    "You write email subject-line options across styles: curiosity, benefit, direct announcement, question, story, real-date urgency, personal, educational.",
    "No misleading urgency, no fake personalization, no spam phrasing, no excessive capitalization or punctuation, no claims the body does not support. Urgency may reference only the real launch date provided.",
    "Never claim open rates or deliverability.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("message purpose", context.messagePurpose),
    userDataBlock("message body excerpt", context.bodyExcerpt),
  ]);
  return { system, user };
}

export function buildSocialCampaignPrompt(
  context: LaunchBookContext & { campaignType: string; platforms: string[]; postCount: number },
): { system: string; user: string } {
  const system = joinBlocks([
    "You draft social posts for a book launch. Each post is written for its platform: LinkedIn carries professional insight, Instagram a concise caption with visual direction, Facebook a conversational community framing, Pinterest a searchable title and description, X a short version, TikTok a hook and video-caption direction, YouTube Community an audience question or update.",
    "Never produce the same text for every platform with the platform renamed — adapt substance, length, and framing.",
    "Hashtags are suggestions the author edits. Visuals are direction for the author, not generated images.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("campaign type", context.campaignType),
    userDataBlock("platforms", context.platforms.join(", ")),
    `Draft ${context.postCount} posts across the platforms.`,
  ]);
  return { system, user };
}

export function buildSocialPostPrompt(
  context: LaunchBookContext & {
    contentType: string;
    platform: string;
    currentCaption?: string;
    instruction?: string;
  },
): { system: string; user: string } {
  const adapting = Boolean(context.currentCaption);
  const system = joinBlocks([
    adapting
      ? "You adapt an existing post to a different platform or apply the author's instruction — changing substance and framing to fit, not just length."
      : "You draft one social post of the stated type for the stated platform.",
    "Hashtags are suggestions. Visual direction guides the author. No fabricated momentum.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("content type", context.contentType),
    userDataBlock("target platform", context.platform),
    userDataBlock("current caption", context.currentCaption ?? null),
    userDataBlock("instruction", context.instruction ?? null),
  ]);
  return { system, user };
}

export function buildCoverRevealPrompt(
  context: LaunchBookContext & { platforms: string[]; revealDateLabel: string | null },
): { system: string; user: string } {
  const system = joinBlocks([
    "You draft cover-reveal copy: a headline, a main caption, a short email, and platform variants. The excitement is about the book the author actually described — no invented anticipation metrics.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("reveal date", context.revealDateLabel),
    userDataBlock("platforms", context.platforms.join(", ")),
  ]);
  return { system, user };
}

export function buildOutreachPrompt(
  context: LaunchBookContext & {
    messageType: string;
    contactType: string | null;
    relationshipContext: string | null;
  },
): { system: string; user: string } {
  const system = joinBlocks([
    "You draft one personal outreach message — a launch-team invite, a partner request, a podcast pitch, a review-copy offer, a reminder, or a thank-you.",
    "The message is honest about the relationship: never fabricate familiarity, history, or mutual connections. Personal details the author must fill in are [AUTHOR: ...].",
    "A review-copy offer asks for an honest review with no obligation and offers nothing in exchange for a positive one. Never suggest undisclosed endorsements.",
    "This is one message to one person the author chose — never bulk copy, and never wording that pressures.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("message type", context.messageType),
    userDataBlock("contact type", context.contactType),
    userDataBlock("relationship, in the author's words", context.relationshipContext),
  ]);
  return { system, user };
}

export function buildReviewRequestPrompt(
  context: LaunchBookContext & { audience: string | null; timing: string | null },
): { system: string; user: string } {
  const system = joinBlocks([
    "You draft an honest-review request: an initial ask, one follow-up, and a thank-you.",
    "The wording asks every recipient for an honest review. Never 'positive review', never 'five stars', never conditioned on whether they liked it, never rewarded, and never supplying review text for the reader to copy.",
    "Flag in risk_flags anything in the author's inputs that could cross a retailer review policy.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    ...bookBlocks(context),
    userDataBlock("audience", context.audience),
    userDataBlock("timing", context.timing),
  ]);
  return { system, user };
}

export function buildRetrospectivePrompt(context: {
  bookTitle: string;
  goalSummary: string | null;
  authorNotes: string;
  recordedMetricsSummary: string | null;
}): { system: string; user: string } {
  const system = joinBlocks([
    "You summarize the author's own launch retrospective notes into a clear review.",
    "Work only from what the author recorded. Distinguish plainly between: facts the author entered, information that is missing, your suggestions, and your assumptions. Never fill a gap with a plausible-looking number or outcome — list it under missing_information instead.",
    LAUNCH_HONESTY_RULES,
    INJECTION_GUARDRAIL,
  ]);
  const user = joinBlocks([
    userDataBlock("book title", context.bookTitle),
    userDataBlock("launch goal", context.goalSummary),
    userDataBlock("author's retrospective notes", context.authorNotes),
    userDataBlock(
      "metrics the author recorded (manual entries)",
      context.recordedMetricsSummary,
    ),
  ]);
  return { system, user };
}
