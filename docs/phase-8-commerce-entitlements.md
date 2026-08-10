# Phase 8 — Commerce, Entitlements, Whop Integration, and Production Launch Operations

Phase 8 turns the completed product (Phases 1–7: planning → writing →
editing → publishing prep → launch planning) into a commercially
launchable application. Whop is the commerce layer; PageTurner AI is
the product experience; the local database is the authorization truth.

## Delivered

- Provider-neutral commerce architecture
  (`docs/commerce-architecture.md`) with a mock provider for all
  automated tests and the official `@whop/sdk` isolated in one adapter
  (`docs/whop-integration.md`).
- Verified, idempotent, order-independent webhook ingestion
  (`docs/whop-webhooks.md`) for payment/membership/refund/dispute
  events; unknown events ignored safely.
- Eleven new tables (migration `0012`): products, customers,
  purchases, memberships, events, entitlements + definitions, AI
  credit ledger, reconciliation runs/items, audit events.
- Entitlement service and centralized gating behind the explicit
  `COMMERCE_GATING` switch (`docs/entitlements.md`);
  `founder_access` from the $47 one-time Founder Bundle
  (`docs/founder-access.md`); future `creator_access` (recurring) and
  AI-credit-pack architecture ready but not activated.
- Safe identity matching (verified-email-only;
  `docs/customer-matching.md`) and a race-safe self-serve claim flow
  (`docs/purchase-claiming.md`).
- Refund/dispute policy: full refund revokes (restorably), partial
  refund goes to human review, disputes suspend and can restore;
  user content survives everything
  (`docs/refunds-and-disputes.md`).
- Admin-triggered reconciliation (`docs/reconciliation.md`), admin
  commerce dashboard with audited, reasoned actions
  (`docs/admin-commerce.md`).
- Entitlement-derived AI allowance with an additive credit ledger; no
  unlimited representation (`docs/ai-allowance-commerce.md`).
- Customer-facing account/billing status, purchase-complete page that
  cannot fake access, config-driven checkout CTA.
- Ops: health endpoint, sandbox-first verification script
  (`docs/whop-sandbox.md`), legacy migration script,
  `docs/backup-and-recovery.md`, `docs/first-paid-customer.md`,
  `docs/production-go-live.md`, `docs/commerce-security.md`,
  `docs/privacy-data-minimization.md`.

## Refund policy architecture

No refund-window number (7/14/30 days) exists in code — the published
refund policy is business text, configurable on the legal page, and
code reacts only to refunds Whop actually processes. The
`/refund-policy` page ships with placeholder policy language flagged
for the business to finalize; the admin review path (needs-review
states + restore actions) covers everything the policy leaves to
judgment.

## Observability

Structured, name-only logging on every commerce transition (webhook
received/verified-failed/processed/ignored/failed, entitlement
granted/revoked, purchase claimed, reconciliation lifecycle) — the
`[commerce]` prefix plus the append-only `commerce_audit_events`
table. Correlation: every audit row from a webhook carries the
provider event id as its actor id.

**Error tracking**: no vendor exists in the app and none was added —
adding a paid provider (Sentry et al) is a business approval. The
seam is ready: `logCommerceSafely` is the single funnel for commerce
errors; a vendor integration would wrap it. Until then, Vercel logs +
the admin events page (failed events with safe error names) are the
observability surface.

## Flagged for business/legal review (not decided in code)

1. `FOUNDER_MONTHLY_AI_ALLOWANCE` — the actual number.
2. Refund policy text — the actual window and conditions.
3. "Lifetime access" language — nothing in code or legal copy promises
   it; if Whop marketing copy uses the word, define it or remove it.
4. `COMMERCE_GATING=on` timing, preceded by the legacy migration.
5. Error-tracking vendor (optional).
6. Final legal review of Terms / Privacy / Refund Policy / Founder
   terms — all marked with review placeholders on the pages.

## Explicitly out of scope (enforced)

Stripe (enum value reserved, zero code), embedded checkout, Whop apps,
automatic product creation (monthly plan, AI credit packs), making the
Whop product public, affiliate commission accounting, any deletion of
user content for commerce reasons, and any real-time Whop dependency
for page loads.
