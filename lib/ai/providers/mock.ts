import type { z } from "zod";

import { AiError } from "../errors";
import type { GenerationKind } from "../types";
import type {
  AiProvider,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from "../types";

/**
 * Deterministic provider for automated tests and local development.
 * Produces stable, obviously-synthetic content and validates it against the
 * request schema, so a schema drift breaks the test suite instead of
 * production. Never touches the network.
 */

const MOCK_POSITIONING = {
  positioningStatement:
    "[Mock] This book helps first-time managers run their first team with confidence through practical scripts.",
  refinedAngle: "[Mock] Scripts over theory: exact words for the hardest conversations.",
  marketGap:
    "[Mock] Competing books explain principles; none hand the reader the words to say.",
  audienceInsight: "[Mock] The reader fears looking incompetent more than making mistakes.",
  uniqueSellingPoints: [
    "[Mock] Word-for-word scripts for feedback conversations.",
    "[Mock] Built from real coaching sessions.",
    "[Mock] Designed for the first 90 days.",
  ],
  suggestedPromise: "[Mock] Run your first team without guessing.",
  risksToAvoid: [
    "[Mock] Positioning as generic leadership advice.",
    "[Mock] Promising outcomes the scripts cannot deliver.",
  ],
};

const MOCK_TITLE_STYLES = [
  "how-to",
  "benefit-driven",
  "curiosity",
  "authority",
  "direct",
  "provocative",
] as const;

const MOCK_TITLES = {
  options: Array.from({ length: 10 }, (_, index) => ({
    title: `[Mock] Title Option ${index + 1}`,
    subtitle: `[Mock] A subtitle naming the reader and outcome (${index + 1})`,
    style: MOCK_TITLE_STYLES[index % MOCK_TITLE_STYLES.length],
    rationale: `[Mock] Why option ${index + 1} fits this reader.`,
  })),
};

const mockChapter = (index: number) => ({
  title: `[Mock] Chapter ${index + 1}`,
  summary: `[Mock] What chapter ${index + 1} delivers for the reader.`,
  keyPoints: [
    `[Mock] Key point ${index + 1}.1`,
    `[Mock] Key point ${index + 1}.2`,
    `[Mock] Key point ${index + 1}.3`,
  ],
  readerOutcome: `[Mock] After chapter ${index + 1} the reader can apply the next step.`,
  estimatedWordCount: 2500,
  sections:
    index === 0
      ? [
          { title: "[Mock] Section A", summary: "[Mock] What section A covers." },
          { title: "[Mock] Section B", summary: "[Mock] What section B covers." },
        ]
      : null,
});

const MOCK_OUTLINE = {
  introduction: {
    summary: "[Mock] Establishes the reader's problem and the book's promise.",
    hook: "[Mock] Opens with the reader's most pressing challenge.",
  },
  chapters: Array.from({ length: 8 }, (_, index) => mockChapter(index)),
  conclusion: {
    summary: "[Mock] Ties the journey together.",
    callToAction: "[Mock] Invites the reader to take the desired next action.",
  },
};

/**
 * A chapter body long enough to be worth counting words in, and shaped
 * like what the real provider is asked for: plain prose with blank-line
 * paragraph breaks and no markup at all. If this ever contains a tag, the
 * conversion path is wrong.
 */
const MOCK_CHAPTER_BODY = [
  "[Mock] The opening paragraph earns the reader's attention by naming the problem they actually have.",
  "[Mock] The first key point is developed here with a concrete worked example the reader can follow step by step.",
  "[Mock] The second key point builds on the first, and the reader is shown exactly what to do differently tomorrow.",
  "[Mock] The closing paragraph consolidates what changed and points at what the next chapter takes up.",
].join("\n\n");

const MOCK_CHAPTER_DRAFT = {
  title: "[Mock] A Refined Chapter Title",
  body: MOCK_CHAPTER_BODY,
  summary: "[Mock] This chapter delivers the reader's first concrete win.",
  // The mock always reports a gap, so every test exercises the path where
  // the model declines to invent the author's material.
  gapsToFill: ["[Mock] The author's own client story belongs in the second section."],
};

const MOCK_SECTION = {
  title: "[Mock] A Refined Section Title",
  body: "[Mock] The section covers its own ground and stops before the next section's.\n\n[Mock] A second paragraph develops the point.",
};

const MOCK_PART = {
  body: "[Mock] A short passage written for exactly the requested part of the chapter.",
};

const MOCK_EDIT = {
  revised: "[Mock] The revised passage, returned on its own with nothing appended.",
  explanation: "[Mock] Tightened the phrasing and removed a hedge.",
};

const MOCK_CHAPTER_SUMMARY = {
  summary:
    "[Mock] The chapter establishes the problem, works through two key points, and closes on a concrete next step.",
  keyTakeaways: ["[Mock] The first takeaway.", "[Mock] The second takeaway."],
};

/**
 * A mock review.
 *
 * Every finding quotes nothing (`original_text: null`) on purpose. Real
 * findings are dropped unless their quotation is actually in the
 * manuscript, and a mock that invented a quotation would either be
 * filtered out — making the mock useless — or tempt someone to weaken the
 * filter. Structural findings quote nothing and are perfectly legitimate.
 *
 * It also always sets `requires_author_judgment` on the claim finding, so
 * every test exercises the path where the tool defers to the author
 * rather than adjudicating a fact.
 */
const MOCK_REVIEW = {
  review_summary:
    "[Mock] The chapters read consistently and deliver what the introduction promises.",
  strengths: ["[Mock] The opening states the reader's problem plainly."],
  risks: ["[Mock] Two chapters cover overlapping ground."],
  findings: [
    {
      finding_type: "possible-flow-issue",
      severity: "medium",
      chapter_reference: 1,
      section_reference: null,
      original_text: null,
      suggested_text: null,
      explanation: "[Mock] The chapter ends without setting up what follows.",
      confidence: 70,
      requires_author_judgment: false,
    },
    {
      finding_type: "unsupported-claim",
      severity: "low",
      chapter_reference: 2,
      section_reference: null,
      original_text: null,
      suggested_text: null,
      explanation:
        "[Mock] A statistic appears without a source. Only you can say where it came from.",
      confidence: 55,
      requires_author_judgment: true,
    },
  ],
  assumptions: ["[Mock] Chapters not shown in full were read only in summary."],
  chapters_reviewed: [1, 2],
};

const MOCK_DIGEST = {
  chapter_reference: 1,
  summary: "[Mock] What this chapter covers and delivers.",
  key_claims: ["[Mock] The first assertion.", "[Mock] The second assertion."],
  terminology: ["[Mock] A coined term"],
  tone_notes: "[Mock] Second person, direct, practical.",
};

/**
 * Mock publishing fixtures.
 *
 * Every one is deliberately free of the things the real prompts forbid:
 * no invented credential, review, award, search volume, category id, or
 * royalty promise. The credibility statement is empty with a warning —
 * so every test exercises the path where nothing was provided and
 * nothing was invented.
 */
const MOCK_DESCRIPTION = {
  headline: "[Mock] Run your first team without guessing.",
  hook: "[Mock] The promotion came with a team, a calendar full of meetings, and no script for any of it.",
  problem: "[Mock] New managers avoid the feedback conversation until it becomes a crisis.",
  promise:
    "[Mock] This book hands you the exact words for the conversations nobody trains you for.",
  benefits: [
    "[Mock] Open a feedback conversation without damaging the relationship.",
    "[Mock] Run a one-to-one that people stop cancelling.",
    "[Mock] Delegate without hovering.",
  ],
  audience: "[Mock] First-time managers in their first two years of leading a team.",
  credibility_statement: "",
  call_to_action: "[Mock] Start with chapter one before your next one-to-one.",
  full_description:
    "[Mock] The promotion came with a team and no script.\n\n[Mock] This book hands you the exact words for the conversations nobody trains you for, so you can run your first team without guessing.\n\n[Mock] Start with chapter one before your next one-to-one.",
  assumptions: ["[Mock] Assumed a professional, warm tone as none was specified."],
  unsupported_claim_warnings: [
    "[Mock] No author credentials were provided, so the description makes no credibility claims. Add your own if you have them.",
  ],
};

const MOCK_KEYWORDS = {
  keyword_candidates: [
    {
      phrase: "[mock] first time manager guide",
      intent: "audience-focused",
      rationale: "[Mock] Names the reader in their own words.",
      specificity: 70,
      relevance: 90,
      risk_flag: "",
    },
    {
      phrase: "[mock] how to give feedback to employees",
      intent: "problem-aware",
      rationale: "[Mock] The book's core problem, phrased as a search.",
      specificity: 75,
      relevance: 85,
      risk_flag: "",
    },
    {
      phrase: "[mock] radical candor",
      intent: "topic-focused",
      rationale: "[Mock] Adjacent topic readers search for.",
      specificity: 60,
      relevance: 50,
      risk_flag:
        "[Mock] This is another book's title — using it as a keyword risks policy problems.",
    },
    {
      phrase: "[mock] one on one meeting template",
      intent: "use-case-focused",
      rationale: "[Mock] A concrete artifact the book provides.",
      specificity: 85,
      relevance: 70,
      risk_flag: "",
    },
    {
      phrase: "[mock] new manager first 90 days",
      intent: "long-tail",
      rationale: "[Mock] Specific phase the reader is in.",
      specificity: 80,
      relevance: 80,
      risk_flag: "",
    },
  ],
  keyword_groups: [
    {
      group: "[Mock] Problem-aware",
      phrases: ["[mock] how to give feedback to employees"],
    },
    {
      group: "[Mock] Audience-focused",
      phrases: ["[mock] first time manager guide", "[mock] new manager first 90 days"],
    },
  ],
  reader_intents: ["[Mock] Fix a feedback problem", "[Mock] Prepare for a new role"],
  excluded_terms: [
    {
      phrase: "[mock] leadership",
      reason: "[Mock] Too broad to signal anything about this book.",
    },
  ],
  assumptions: ["[Mock] Assumed the amazon.com marketplace."],
  risk_flags: ["[Mock] One candidate names another book and needs your judgment."],
};

const MOCK_CATEGORY_DIRECTIONS = {
  thematic_directions: [
    "[Mock] Shelves for new-manager and first-leadership-role guidance — verify what this tree is called inside KDP today.",
    "[Mock] Business communication and feedback shelves.",
  ],
  audience_directions: ["[Mock] Categories aimed at early-career professionals."],
  problem_directions: ["[Mock] Workplace-conversation and difficult-conversation shelves."],
  outcome_directions: ["[Mock] Team-effectiveness and management-skills shelves."],
  comparable_title_notes: [
    "[Mock] Find three books your reader already owns and note the categories their listings show today.",
  ],
  verification_required: true,
};

const MOCK_METADATA_REVIEW = {
  issues: [
    {
      field: "subtitle",
      concern: "[Mock] The publishing subtitle differs from the manuscript subtitle.",
      severity: "info",
    },
  ],
  assumptions: ["[Mock] Compared only the fields provided."],
};

const MOCK_READINESS_SUMMARY = {
  strengths: ["[Mock] A final export is selected and metadata is complete."],
  missing_items: ["[Mock] No keyword set has been marked selected yet."],
  warnings: ["[Mock] The selected export predates the latest manuscript change."],
  recommended_next_actions: ["[Mock] Select your final keywords, then review pricing."],
  assumptions: ["[Mock] Based only on the completion flags provided."],
};

/**
 * Mock launch fixtures.
 *
 * Deliberately free of everything the launch prompts forbid: no fake
 * sales, reviews, testimonials, scarcity, rankings, urgency, partnerships,
 * metrics, or guaranteed results. Placeholders are explicit
 * `[AUTHOR: ...]` markers, and the risk/missing-data arrays are always
 * populated so every test exercises the warning paths.
 */
const MOCK_LAUNCH_STRATEGY = {
  recommended_launch_type: "14_day" as const,
  rationale:
    "[Mock] With a small list and limited weekly time, a focused two-week runway concentrates effort where the author already has a relationship.",
  primary_goal: "[Mock] Email list growth",
  secondary_goals: ["[Mock] Honest reviews"],
  suggested_channels: ["email", "reviews"] as ("email" | "social" | "outreach" | "reviews")[],
  essential_assets: ["[Mock] Final cover", "[Mock] Author bio", "[Mock] Sales link"],
  optional_assets: ["[Mock] Quote graphic"],
  risks: ["[Mock] A compressed runway leaves little room for a delayed listing."],
  assumptions: ["[Mock] Assumed the audience estimate the author entered is roughly right."],
  first_five_actions: [
    "[Mock] Confirm the launch date.",
    "[Mock] Draft email one.",
    "[Mock] Prepare the cover-reveal asset.",
  ],
};

const mockEmailDraft = (sequence: number, purpose: string) => ({
  sequence_number: sequence,
  purpose: `[Mock] ${purpose}`,
  subject_line_options: [`[Mock] Subject A for message ${sequence}`, `[Mock] Subject B`],
  preview_text: `[Mock] Preview text for message ${sequence}.`,
  body: `[Mock] Opening paragraph for ${purpose}.\n\n[Mock] Core message with a placeholder: [AUTHOR: add your own example here].\n\n[Mock] Closing with one clear call to action.`,
  call_to_action: "[Mock] Read the first chapter at [LINK].",
  timing_guidance: `[Mock] Typically sent around day ${sequence - 5} of the runway.`,
});

const MOCK_LAUNCH_EMAIL_CAMPAIGN = {
  campaign_name: "[Mock] Seven-Email Launch",
  audience: "[Mock] Existing subscribers who opted in.",
  campaign_goal: "[Mock] Announce the book honestly and invite an honest review.",
  messages: [
    mockEmailDraft(1, "The problem and why the book exists"),
    mockEmailDraft(2, "The author story"),
    mockEmailDraft(3, "What the reader will learn"),
    mockEmailDraft(4, "Cover reveal"),
    mockEmailDraft(5, "Launch announcement"),
    mockEmailDraft(6, "Reader questions"),
    mockEmailDraft(7, "Follow-up and honest review request"),
  ],
  assumptions: ["[Mock] Assumed a warm list; no open-rate figures exist or are claimed."],
  unsupported_claim_warnings: [
    "[Mock] Replace every [AUTHOR: ...] placeholder before sending — nothing was invented for you.",
  ],
};

// The extra sequence_number key is stripped by the Zod schema at parse time.
const MOCK_LAUNCH_EMAIL_MESSAGE = {
  ...mockEmailDraft(1, "Single drafted message"),
  assumptions: ["[Mock] Assumed the audience already knows the author."],
  unsupported_claim_warnings: ["[Mock] The example in paragraph two is a placeholder."],
};

const MOCK_LAUNCH_SUBJECT_LINES = {
  options: [
    {
      style: "curiosity" as const,
      subject_line: "[Mock] The chapter nobody writes",
      preview_text: "",
    },
    {
      style: "benefit" as const,
      subject_line: "[Mock] Run your first team without guessing",
      preview_text: "",
    },
    {
      style: "announcement" as const,
      subject_line: "[Mock] The book is here",
      preview_text: "",
    },
    {
      style: "date_urgency" as const,
      subject_line: "[Mock] Launching on [AUTHOR: real date]",
      preview_text: "",
    },
  ],
  warnings: ["[Mock] The date-urgency option must reference your real launch date only."],
  assumptions: ["[Mock] Assumed a professional, warm tone."],
};

const mockSocialPost = (key: string, platform: string, contentType: string) => ({
  post_key: key,
  content_type: contentType,
  platform,
  headline: `[Mock] ${platform} headline`,
  caption:
    platform === "linkedin"
      ? `[Mock] A professional insight drawn from the book's core promise, framed for peers on LinkedIn, with a longer reflective paragraph and a question to the reader.`
      : platform === "instagram"
        ? `[Mock] Short, warm Instagram caption with visual direction and a clear CTA.`
        : `[Mock] Conversational ${platform} caption inviting the community to respond.`,
  call_to_action: "[Mock] Link in bio / [LINK].",
  visual_direction: `[Mock] Show the cover on a plain background for ${platform}.`,
  hashtag_suggestions: ["[mock]newbook", "[mock]nonfiction"],
  timing_guidance: "[Mock] Around launch week.",
});

const MOCK_LAUNCH_SOCIAL_CAMPAIGN = {
  campaign_name: "[Mock] Launch Week",
  campaign_goal: "[Mock] Announce the book to existing followers.",
  selected_platforms: ["instagram", "facebook", "linkedin"],
  posts: [
    mockSocialPost("announcement", "instagram", "announcement"),
    mockSocialPost("announcement", "facebook", "announcement"),
    mockSocialPost("announcement", "linkedin", "announcement"),
    mockSocialPost("launch-day", "instagram", "launch_day"),
  ],
  assumptions: ["[Mock] Assumed the author already has accounts on the selected platforms."],
  verification_notes: ["[Mock] Confirm the sales link works before posting anything."],
};

const MOCK_LAUNCH_SOCIAL_POST = {
  ...mockSocialPost("single", "linkedin", "announcement"),
  assumptions: ["[Mock] Assumed a professional audience on this platform."],
};

const MOCK_LAUNCH_COVER_REVEAL = {
  reveal_headline: "[Mock] The cover is here",
  reveal_caption: "[Mock] A caption revealing the cover and what the book promises the reader.",
  email_subject: "[Mock] First look: the cover",
  email_body:
    "[Mock] A short email revealing the cover.\n\n[Mock] One paragraph on what the book delivers, and when it arrives: [AUTHOR: real date].",
  platform_variants: [
    { platform: "instagram", caption: "[Mock] Instagram reveal caption with visual focus." },
    {
      platform: "linkedin",
      caption: "[Mock] LinkedIn reveal framed as a milestone with an insight.",
    },
  ],
  call_to_action: "[Mock] Follow along for launch day.",
  assumptions: ["[Mock] Assumed the final cover asset is approved."],
};

const MOCK_LAUNCH_OUTREACH = {
  message_type: "launch_team_invite",
  subject: "[Mock] Would you join my launch team?",
  body: "[Mock] A personal invitation that names the real relationship: [AUTHOR: how you know them].\n\n[Mock] What joining involves, plainly, and that an honest review — whatever it says — is the only ask.",
  follow_up: "[Mock] One gentle follow-up a week later, easy to decline.",
  ethical_notes: [
    "[Mock] The ask is for honest feedback only; nothing is offered in exchange for favorable coverage.",
  ],
  assumptions: ["[Mock] Assumed the recipient already knows the author."],
};

const MOCK_LAUNCH_REVIEW_REQUEST = {
  request_text:
    "[Mock] If you've read the book, an honest review — whatever you truly thought — would mean a lot and helps other readers decide.",
  follow_up_text:
    "[Mock] A single gentle reminder, easy to ignore, asking again for an honest review.",
  thank_you_text: "[Mock] Thank you for reading and for any honest review you chose to leave.",
  risk_flags: ["[Mock] Do not add any wording that asks only satisfied readers to review."],
  honesty_confirmation:
    "[Mock] Every request asks for an honest review with no conditions and no rewards.",
};

const MOCK_LAUNCH_RETROSPECTIVE = {
  summary: "[Mock] A summary built only from the notes the author recorded.",
  wins: ["[Mock] The email sequence went out on schedule (author-recorded)."],
  challenges: ["[Mock] The author noted social posting fell behind mid-week."],
  lessons: ["[Mock] Preparing assets earlier would have eased launch week (author's note)."],
  repeat: ["[Mock] The personal story email the author said resonated."],
  change: ["[Mock] Start the countdown earlier, per the author's note."],
  next_30_days: "[Mock] Continue the evergreen promotion plan the author outlined.",
  next_90_days: "[Mock] Revisit pricing and gather more honest reviews, as the author planned.",
  missing_information: [
    "[Mock] No sales or download figures were recorded, so none are summarized.",
  ],
  assumptions: ["[Mock] Assumed the recorded notes are complete for the launch window."],
};

const MOCK_OUTPUTS: Record<GenerationKind, unknown> = {
  positioning: MOCK_POSITIONING,
  titles: MOCK_TITLES,
  outline: MOCK_OUTLINE,
  "outline-chapter": { chapter: mockChapter(1) },
  // Phase 4: chapter writing.
  "chapter-draft-generation": MOCK_CHAPTER_DRAFT,
  "chapter-section-generation": MOCK_SECTION,
  "chapter-introduction-generation": MOCK_PART,
  "chapter-conclusion-generation": MOCK_PART,
  "chapter-transition-generation": MOCK_PART,
  "chapter-summary-generation": MOCK_CHAPTER_SUMMARY,
  "rewrite-selection": MOCK_EDIT,
  "expand-selection": MOCK_EDIT,
  "shorten-selection": MOCK_EDIT,
  "simplify-selection": MOCK_EDIT,
  "strengthen-selection": MOCK_EDIT,
  "tone-adjustment": MOCK_EDIT,
  "clarity-improvement": MOCK_EDIT,
  "grammar-improvement": MOCK_EDIT,
  "manuscript-review": MOCK_REVIEW,
  "chapter-digest": MOCK_DIGEST,
  "book-description-generation": MOCK_DESCRIPTION,
  "book-description-revision": MOCK_DESCRIPTION,
  "keyword-ideation": MOCK_KEYWORDS,
  "category-directions": MOCK_CATEGORY_DIRECTIONS,
  "metadata-review": MOCK_METADATA_REVIEW,
  "readiness-summary": MOCK_READINESS_SUMMARY,
  // Phase 7: launch planning and marketing.
  "launch-strategy": MOCK_LAUNCH_STRATEGY,
  "launch-email-campaign": MOCK_LAUNCH_EMAIL_CAMPAIGN,
  "launch-email-message": MOCK_LAUNCH_EMAIL_MESSAGE,
  "launch-email-revision": MOCK_LAUNCH_EMAIL_MESSAGE,
  "launch-subject-lines": MOCK_LAUNCH_SUBJECT_LINES,
  "launch-social-campaign": MOCK_LAUNCH_SOCIAL_CAMPAIGN,
  "launch-social-post": MOCK_LAUNCH_SOCIAL_POST,
  "launch-platform-adaptation": MOCK_LAUNCH_SOCIAL_POST,
  "launch-cover-reveal": MOCK_LAUNCH_COVER_REVEAL,
  "launch-outreach": MOCK_LAUNCH_OUTREACH,
  "launch-review-request": MOCK_LAUNCH_REVIEW_REQUEST,
  "launch-retrospective": MOCK_LAUNCH_RETROSPECTIVE,
};

export function createMockProvider(): AiProvider {
  return {
    name: "mock",

    async generateStructured<Schema extends z.ZodType>(
      request: StructuredGenerationRequest<Schema>,
    ): Promise<StructuredGenerationResult<z.infer<Schema>>> {
      const sample = MOCK_OUTPUTS[request.kind];
      const parsed = request.schema.safeParse(sample);
      if (!parsed.success) {
        // A mock that no longer matches the schema is a bug in our code.
        throw new AiError(
          "invalid-output",
          `Mock output for "${request.kind}" no longer matches its schema`,
        );
      }
      return {
        output: parsed.data as z.infer<Schema>,
        model: "mock",
        inputTokens: Math.ceil((request.system.length + request.user.length) / 4),
        outputTokens: 500,
      };
    },
  };
}
