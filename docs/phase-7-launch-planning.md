# Phase 7 — Launch Planning and Marketing Resources

Phase 7 completes the guided author journey: a launch-planning and
marketing workspace that helps an author prepare, schedule, execute, and
review a book launch — and brings project progress from 90% to 100%.

**The product prepares and guides. The author reviews, approves, sends,
posts, and executes.** Nothing in this phase sends email, posts to any
platform, touches a retailer, contacts anyone, or processes payments.

## Entry requirements

Launch planning opens before publication. The workspace distinguishes
(from stored Phase 6 facts, never a client claim): preparing before
publication, publication planned, uploaded/in review, live, listing
verified, launch in progress, launch completed, evergreen promotion.
Warnings surface publishing gaps (no final export, incomplete metadata,
unapproved description, unreviewed pricing, missing link, past or
pre-publication launch dates, incomplete assets) — **warnings never
prevent planning**. Only true blockers gate: an open blocking manuscript
finding blocks ready-to-launch, and next-action recommendations always
resolve blockers before marketing work.

## The workspace

Seventeen routes under `/dashboard/projects/[projectId]/launch`:
overview, readiness, strategy, timeline, calendar, checklist, assets,
emails (+ per-campaign), social (+ per-campaign), cover-reveal,
launch-team, reviews, results, retrospective, history. All authenticate
server-side, verify ownership in every query, and 404 identically for
missing and foreign records.

- **Strategy** — six launch types (30/14/7-day, same-day, evergreen,
  custom), nine goals (sales is one option, never the assumption),
  selected channels (email/social/outreach/reviews — only selected
  channels count anywhere), dates and time zone, links, optional budget.
  Explicit save with a concurrency token.
- **Timeline & checklist** — one set of `launch_tasks` viewed by date or
  by section, seeded deterministically from versioned in-code templates
  (docs/launch-timelines.md). Regeneration preserves completed work.
- **Calendar** — agenda-first, keyboard-accessible date controls;
  overdue derived from due dates at read time, never stored.
- **Assets** — tracking records (status + URL + notes); no upload
  required; tool-agnostic guidance.
- **Emails** — campaigns with versioned messages; the seven-email
  sequence seeds from Resource #5 templates; every write path (manual
  and AI) passes the shared rich-text sanitizer; copy-plain-text and
  copy-safe-HTML; "sent externally" records what the author did in
  their own tools. No provider integration, no credentials, no sending.
- **Social** — campaigns with genuinely platform-specific versioned
  posts; hashtags are labeled suggestions; nothing posts.
- **Cover reveal** — optional; can be marked not applicable.
- **Launch team** — author-entered contacts with recorded consent
  basis; ethical outreach drafts; no bulk messaging, no automation, no
  scraped contacts; contact identity never enters AI prompts or
  activity summaries.
- **Reviews** — the honest-review workflow: neutral wording, an
  explicit honesty acknowledgment before "ready", deterministic risk
  flags for policy-crossing wording (flagged, never silently rewritten
  or blocked).
- **Results** — manual metrics only, labeled as such; no attribution,
  causation, or projections.
- **Retrospective** — the author's own review; AI may summarize what
  was recorded and must list what is missing rather than invent it.
- **History** — append-only launch events.

## AI boundaries

Twelve versioned launch generation kinds through the established
gateway (usage-tracked under "Launch tools", mock-provider-backed in
tests). AI output is always a draft: email/social/outreach drafts
persist unapproved; strategy, subject-lines, cover-reveal,
review-request, and retrospective tools persist nothing. AI never
invents sales, reviews, rankings, metrics, scarcity, deadlines,
discounts, credentials, or partnerships — schemas have no slot for
them, prompts forbid them, and mocks exercise the warning paths.
Deterministic date math and checklist logic never touch AI and never
count against the AI allowance. Manual workflows fully function with AI
exhausted, failing, or absent.

## Progress

`LAUNCH_POINTS` (10) is now consumed: `deriveLaunchState` produces a
completion fraction over the _selected_ journey's applicable weights
(docs/launch-readiness.md), and `syncProjectProgress` folds it into
overall progress. 100 is reachable exactly when the selected journey is
complete — an email-only launch is never blocked by social tasks, an
evergreen launch never by countdown posts, and a skipped required task
never counts as done.

## Out of scope (deliberately)

No social posting or platform credentials; no email sending or provider
credentials; no advertising integrations; no automated outreach or
review solicitation; no review-gating, purchased or fabricated reviews;
no Amazon/KDP actions or credentials; no scraping; no guarantees of
sales, rankings, or revenue; no Whop/Stripe/checkout/payments. Launch
profiles store public sales/checkout/retailer URLs as validated
https-only links — a future Commerce phase (docs/architecture.md,
"Phase 8 recommendation") can build on them without schema change.
