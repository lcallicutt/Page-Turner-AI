# Phase 6 — Publishing Preparation and Interactive KDP Readiness

Guides an author from an exported manuscript to a live, verified Amazon
listing — without ever acting inside Amazon. The product prepares; the
author publishes.

## What exists after this phase

Fourteen routes under `/dashboard/projects/[id]/publishing`: the
overview, readiness, metadata, description, keywords, categories,
pricing, ISBN, files, the interactive KDP checklist, proof, live
listing, Author Central, and history. Plus
`POST /api/projects/[id]/ai/publishing` (six tools) and
`/dashboard/resources/kdp-checklist` (Resource #4).

Twelve tables (migrations `0009`, `0010`): publishing_profiles,
book_metadata, book_descriptions, keyword_sets, keyword_candidates,
category_research_items, pricing_plans, isbn_decisions,
publishing_requirement_references, publishing_checklist_items,
publishing_events, listing_verifications, author_central_tasks.

## The decisions worth knowing

### Requirements are data with provenance

Amazon's rules change under Amazon's control. Every rule the product
mentions is a `publishing_requirement_references` row shown with its
official kdp.amazon.com source URL and last-verified date
(`docs/requirement-references.md`). Seeds ship as `needs_review` with no
verification date — verification is a human act with a timestamp, and
faking it would manufacture exactly the confidence this system prevents.
No third-party blog is ever a source. No unstable numeric value is
hardcoded anywhere: royalty rates are inputs the author enters from
KDP's current terms.

### Three readiness concepts, never collapsed

Preparation progress (weighted 0–1, documented in
`lib/publishing/readiness.ts`), ready-for-upload (a boolean over what an
upload actually needs — live-listing verification is deliberately
excluded, because a listing that is not live cannot be verified), and
published-and-verified. All derived from stored rows; a client-supplied
score changes nothing. Publishing preparation is worth 5 of the
project's 100 points; a prepared, published, verified book reads **90**,
with the last 10 belonging to launch.

### The product never touches Amazon

No login, no submission, no scraping, no credential storage. The
account checklist tracks _that a step was done_ — tax and banking
details go only into Amazon's own forms, and no schema in this phase has
a field that could hold them. Listing verification is the author's own
eyes on the live page; a URL proves nothing and sets nothing.

### AI output is advice

A generated description is stored as a draft the author must approve.
Keyword ideas land unselected, with risk flags and guidance-only scores
— there is no search-volume field because no real data exists. Category
directions are shelves to verify, never current names or IDs
(`verification_required` is a literal `true`). The readiness summary
describes the deterministic flags; it cannot mark anything complete.
Every manual workflow works with AI exhausted, failing, or absent.

### Honesty rules carried from the plan to the listing

No invented reviews, awards, credentials, sales, or outcomes anywhere:
in prompts, in mocks, in templates, in validation. The description
validator flags review patterns, bestseller claims, and guarantees as
guidance — and states that passing it is not retailer acceptance.

### A skipped required item never counts as complete

Skipping is honest and visible; only completion satisfies a
requirement. Format-conditional tasks are seeded only for selected
formats, additively — deselecting a format never deletes completed work.

## Deviations, documented

- Forms save explicitly with visible state rather than autosaving;
  checklist toggles save immediately. Metadata carries an updated-at
  conflict token; other forms are last-write-wins (their collision cost
  is a re-entry, not a lost manuscript).
- Screenshot evidence is not supported: the existing upload system is
  export-output-only, and evidence is a note and URL instead.
- Keyword grouping and author-bio revision fold into the ideation and
  description-revision tools rather than being separate prompts.
- Documentation is consolidated: this file plus
  `docs/requirement-references.md`, with subsystem detail in the code's
  own doc comments (`readiness.ts`, `pricing.ts`,
  `checklist-definitions.ts`, the schema files) — the same
  one-place-per-decision rule as earlier phases.

## Verification

624 unit/integration tests against real PostgreSQL; 89 Playwright flows
passing (29 credential-gated signed-in journeys skip without
`E2E_CLERK_USER_EMAIL`). Migrations verified on a fresh chain (43
tables) and applied onto a live Phase 1–5 database with data intact.
Break-tested: skipped-counts-as-complete and
listing-verification-required-for-upload were each reintroduced and
caught.
