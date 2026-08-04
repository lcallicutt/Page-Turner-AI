/**
 * The launch-readiness model — documented here and in
 * docs/launch-readiness.md, computed only from saved rows.
 *
 * Separate concepts, deliberately not collapsed:
 *
 * 1. **Launch preparation progress** (0–1) — how much of the *selected*
 *    journey is done, weighted below. Feeds the project's final 10
 *    points.
 * 2. **Ready to launch** — every required area for the chosen strategy
 *    is complete and no publishing blocker remains.
 * 3. **Launch in progress / completed / retrospective completed** —
 *    author-recorded lifecycle facts on the profile.
 *
 * The weights below sum to 100. A component that does not apply to the
 * selected strategy (the email component of a social-only launch, say)
 * is excluded from BOTH the numerator and the denominator, and the
 * remaining weights rescale — so an email-only launch reaches 100% of
 * its own journey without a single social post, while nothing lets a
 * *required, applicable* item be skipped. AI cannot mark anything here;
 * clients cannot either — every input is derived server-side.
 */

export const LAUNCH_WEIGHTS = {
  strategySelected: 8,
  timelineCreated: 10,
  checklistInitialized: 5,
  bookListingReady: 10,
  assetsReady: 12,
  emailPrepared: 15,
  socialPrepared: 15,
  outreachPrepared: 8,
  reviewWorkflowPrepared: 5,
  launchDayComplete: 5,
  postLaunchComplete: 4,
  resultsRecorded: 1,
  retrospectiveCompleted: 2,
} as const;

export interface LaunchProgressState {
  strategySelected: boolean;
  timelineCreated: boolean;
  checklistInitialized: boolean;
  bookListingReady: boolean;
  assetsReady: boolean;
  /** Channel applicability, from the profile's selected channels. */
  emailApplicable: boolean;
  emailPrepared: boolean;
  socialApplicable: boolean;
  socialPrepared: boolean;
  outreachApplicable: boolean;
  outreachPrepared: boolean;
  reviewsApplicable: boolean;
  reviewWorkflowPrepared: boolean;
  launchDayComplete: boolean;
  postLaunchComplete: boolean;
  resultsRecorded: boolean;
  retrospectiveCompleted: boolean;
}

export const EMPTY_LAUNCH_PROGRESS: LaunchProgressState = {
  strategySelected: false,
  timelineCreated: false,
  checklistInitialized: false,
  bookListingReady: false,
  assetsReady: false,
  emailApplicable: false,
  emailPrepared: false,
  socialApplicable: false,
  socialPrepared: false,
  outreachApplicable: false,
  outreachPrepared: false,
  reviewsApplicable: false,
  reviewWorkflowPrepared: false,
  launchDayComplete: false,
  postLaunchComplete: false,
  resultsRecorded: false,
  retrospectiveCompleted: false,
};

interface WeightedComponent {
  weight: number;
  applicable: boolean;
  done: boolean;
}

function components(state: LaunchProgressState): WeightedComponent[] {
  const w = LAUNCH_WEIGHTS;
  return [
    { weight: w.strategySelected, applicable: true, done: state.strategySelected },
    { weight: w.timelineCreated, applicable: true, done: state.timelineCreated },
    { weight: w.checklistInitialized, applicable: true, done: state.checklistInitialized },
    { weight: w.bookListingReady, applicable: true, done: state.bookListingReady },
    { weight: w.assetsReady, applicable: true, done: state.assetsReady },
    { weight: w.emailPrepared, applicable: state.emailApplicable, done: state.emailPrepared },
    {
      weight: w.socialPrepared,
      applicable: state.socialApplicable,
      done: state.socialPrepared,
    },
    {
      weight: w.outreachPrepared,
      applicable: state.outreachApplicable,
      done: state.outreachPrepared,
    },
    {
      weight: w.reviewWorkflowPrepared,
      applicable: state.reviewsApplicable,
      done: state.reviewWorkflowPrepared,
    },
    { weight: w.launchDayComplete, applicable: true, done: state.launchDayComplete },
    { weight: w.postLaunchComplete, applicable: true, done: state.postLaunchComplete },
    { weight: w.resultsRecorded, applicable: true, done: state.resultsRecorded },
    { weight: w.retrospectiveCompleted, applicable: true, done: state.retrospectiveCompleted },
  ];
}

/**
 * Launch preparation progress, 0–1, over the applicable weights only.
 * Reaches 1 exactly when every applicable component of the selected
 * journey is done — never before, and never gated on excluded channels.
 */
export function calculateLaunchCompletion(state: LaunchProgressState): number {
  const applicable = components(state).filter((component) => component.applicable);
  const total = applicable.reduce((sum, component) => sum + component.weight, 0);
  if (total === 0) return 0;
  const achieved = applicable
    .filter((component) => component.done)
    .reduce((sum, component) => sum + component.weight, 0);
  return Math.min(achieved / total, 1);
}

export interface LaunchReadinessInput {
  state: LaunchProgressState;
  /** Open blocking manuscript findings — from the canonical publishing derivation. */
  blockingFindingsCount: number;
  /** A primary sales/listing link exists on the launch or publishing profile. */
  primaryLinkPresent: boolean;
  /** target date set, or the strategy is evergreen (which needs none). */
  launchDateOrEvergreen: boolean;
}

/**
 * Ready to launch: everything an active launch actually needs. Post-launch
 * work (results, retrospective, follow-up) is deliberately excluded — it
 * cannot precede the launch. A launch with no channels selected is a
 * deliberate minimal launch and is not blocked for that choice.
 */
export function isReadyToLaunch(input: LaunchReadinessInput): boolean {
  const { state } = input;
  return (
    state.strategySelected &&
    input.launchDateOrEvergreen &&
    input.blockingFindingsCount === 0 &&
    input.primaryLinkPresent &&
    state.timelineCreated &&
    state.bookListingReady &&
    state.assetsReady &&
    (!state.emailApplicable || state.emailPrepared) &&
    (!state.socialApplicable || state.socialPrepared) &&
    (!state.outreachApplicable || state.outreachPrepared) &&
    (!state.reviewsApplicable || state.reviewWorkflowPrepared)
  );
}

export interface LaunchIssue {
  severity: "blocking" | "warning";
  message: string;
  href: string;
}

export interface NextLaunchActionInput {
  blockingFindingsCount: number;
  /** Publishing readiness gaps that block an upload (from Phase 6). */
  publishingReadyForUpload: boolean;
  bookLive: boolean;
  primaryLinkPresent: boolean;
}

/**
 * The next most useful launch step, in journey order. True blockers
 * pre-empt everything: an open blocking manuscript finding or a
 * publishing gap is resolved before any marketing content is written.
 */
export function nextLaunchAction(
  state: LaunchProgressState,
  base: string,
  input: NextLaunchActionInput,
): { label: string; href: string } {
  if (input.blockingFindingsCount > 0)
    return {
      label: "Resolve blocking manuscript issues",
      href: `${base}/manuscript/findings`,
    };
  if (!input.publishingReadyForUpload && !input.bookLive)
    return {
      label: "Finish publishing preparation",
      href: `${base}/publishing/readiness`,
    };
  if (!state.strategySelected)
    return { label: "Choose your launch strategy", href: `${base}/launch/strategy` };
  if (!state.timelineCreated)
    return { label: "Set your launch date and timeline", href: `${base}/launch/timeline` };
  if (!input.primaryLinkPresent)
    return { label: "Record your sales or listing link", href: `${base}/launch/strategy` };
  if (!state.bookListingReady)
    return { label: "Finish book and listing tasks", href: `${base}/launch/checklist` };
  if (!state.assetsReady)
    return { label: "Prepare your launch assets", href: `${base}/launch/assets` };
  if (state.emailApplicable && !state.emailPrepared)
    return { label: "Prepare your email campaign", href: `${base}/launch/emails` };
  if (state.socialApplicable && !state.socialPrepared)
    return { label: "Prepare your social campaign", href: `${base}/launch/social` };
  if (state.outreachApplicable && !state.outreachPrepared)
    return { label: "Prepare launch-team outreach", href: `${base}/launch/launch-team` };
  if (state.reviewsApplicable && !state.reviewWorkflowPrepared)
    return { label: "Prepare your honest review request", href: `${base}/launch/reviews` };
  if (!state.launchDayComplete)
    return { label: "Work through launch day", href: `${base}/launch/checklist` };
  if (!state.postLaunchComplete)
    return { label: "Complete post-launch follow-up", href: `${base}/launch/checklist` };
  if (!state.resultsRecorded)
    return { label: "Record your early results", href: `${base}/launch/results` };
  if (!state.retrospectiveCompleted)
    return {
      label: "Complete your launch retrospective",
      href: `${base}/launch/retrospective`,
    };
  return { label: "Your launch journey is complete", href: `${base}/launch` };
}
