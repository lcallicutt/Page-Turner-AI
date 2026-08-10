# Commerce Architecture

Phase 8 makes PageTurner AI commercially launchable without coupling the
product to Whop. The core principle:

> **Whop must not become the authorization system.** The application
> database is the canonical local authorization state; Whop is an
> external commerce source that produces verified commerce events.

```
Whop
    ↓ verified webhook / reconciliation
Commerce records          (commerce_* tables)
    ↓
Entitlement service       (lib/commerce/entitlement-service.ts)
    ↓
PageTurner AI access decisions   (requireEntitlement / hasEntitlement)
    ↓
Clerk-authenticated user
```

No protected page load ever calls Whop. Core app availability does not
depend on Whop uptime — if Whop is down, existing entitlements keep
working; only new purchase ingestion pauses (and Whop retries webhooks).

## Layers

| Layer                      | Location                                            | Knows about Whop?                      |
| -------------------------- | --------------------------------------------------- | -------------------------------------- |
| Provider adapters          | `lib/commerce/providers/whop/*`, `providers/mock/*` | **Only** place `@whop/sdk` is imported |
| Provider contract          | `lib/commerce/providers/types.ts`                   | No — normalized types only             |
| Domain types               | `lib/commerce/types.ts`                             | No                                     |
| Ingestion + processors     | `lib/commerce/commerce-service.ts`                  | No                                     |
| Identity matching + claims | `lib/commerce/identity-service.ts`                  | No (Clerk yes)                         |
| Entitlements               | `lib/commerce/entitlement-service.ts`               | No                                     |
| Reconciliation             | `lib/commerce/reconciliation-service.ts`            | Via the provider contract              |
| Gating                     | `lib/commerce/gating.ts`                            | No                                     |
| Admin authz                | `lib/commerce/admin.ts`                             | No                                     |
| Actions                    | `lib/actions/commerce.ts`                           | No                                     |
| Webhook inlet              | `app/api/webhooks/whop/route.ts`                    | Via the provider contract              |

## Provider abstraction

`CommerceProvider` (`lib/commerce/providers/types.ts`):

- `verifyWebhook(rawBody, headers)` → `NormalizedCommerceEvent` — the
  ONLY path from the outside world into the pipeline; throws typed
  `CommerceError("invalid-signature" | "invalid-payload")`.
- `fetchProduct` / `fetchPayment` / `fetchMembership` — null for
  "does not exist", throw for operational failures.
- `listPayments({limit})` — reconciliation input.

Two implementations exist: `WhopCommerceProvider` (real; zod-validates
every SDK response before mapping) and `MockCommerceProvider`
(in-memory; **still enforces webhook signatures** so tests exercise the
reject path). Selection: `COMMERCE_PROVIDER` env (`whop` | `mock`) via
`provider-registry.ts`. Future providers (`stripe`, `manual`,
`promotion`, `admin`) are enum values already present in the schema; no
Stripe code exists in this phase.

## Normalized domain

`lib/commerce/types.ts` defines `NormalizedProduct/Customer/Purchase/
Membership/Refund/Dispute` and `NormalizedCommerceEvent`. Amounts are
integer minor units; emails are lowercased/trimmed; provider statuses
are collapsed to small local sets with the provider's own string kept
verbatim where reconciliation needs it.

## Tables (migration 0012)

`commerce_products` (catalog + mapping), `commerce_customers` (buyer
identities + match state), `commerce_purchases` (payments;
`(provider, provider_payment_id)` unique), `commerce_memberships`,
`commerce_events` (idempotency ledger; `(provider, provider_event_id)`
unique), `entitlements` (+ `entitlement_definitions` catalog),
`ai_credit_ledger` (additive credits), `commerce_reconciliation_runs`/
`_items`, `commerce_audit_events` (append-only). Details:
`docs/database.md`.

## Key invariants

1. Nothing outside `lib/commerce/providers` imports `@whop/sdk`.
2. Access decisions read `entitlements` only.
3. Events persist before processing; processing is replay-safe.
4. Product recognition is by `(provider, provider_product_id)` — never
   display name, price, or slug.
5. No commerce state change ever deletes user content.
6. Client input never proves payment: not query params, not redirects,
   not client-supplied prices or ids.
