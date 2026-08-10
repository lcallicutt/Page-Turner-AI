# Entitlements

The provider-neutral answer to "what is this authenticated user entitled
to use?" — `lib/commerce/entitlement-service.ts` over the
`entitlements` table, keyed by Clerk user id + entitlement key
(one row per pair, unique).

## Keys

| Key              | Status                | Meaning                                           |
| ---------------- | --------------------- | ------------------------------------------------- |
| `founder_access` | **active** (sellable) | Founder Bundle access (`docs/founder-access.md`)  |
| `creator_access` | defined, inactive     | Future recurring plan — architecture only         |
| `legacy_access`  | defined, inactive     | Pre-commerce accounts migrated by explicit script |

`entitlement_definitions` is the data-driven catalog (name, feature
flags, `default_ai_allowance`). New plans arrive as rows, not schema or
code changes. `seedEntitlementDefinitions()` is idempotent; the founder
allowance value comes from `FOUNDER_MONTHLY_AI_ALLOWANCE` — no number
is invented in code, and **no representation of "unlimited" exists**.

## Service surface

- `getUserEntitlements(clerkUserId)` — all rows, for account/admin UI.
- `hasEntitlement(clerkUserId, key)` — active now (an active row with a
  past `ends_at` answers false).
- `grantEntitlement(...)` — idempotent upsert on (user, key); requires
  actor + reason; audited. Duplicate webhooks can never double-grant.
- `revokeEntitlement(...)` — `revoked` (decision), `inactive`
  (reversible suspension), or `expired`; audited; **never touches user
  content**.
- `recomputeEntitlementsForUser(...)` — deterministic re-derivation
  from stored commerce records; used by reconciliation and dispute
  resolution. Admin/promotion/legacy grants are never recomputed away.

## Statuses

`active`, `inactive` (suspended — dispute review), `revoked`
(decision — full refund, dispute lost, admin), `expired` (time-bounded
grant lapsed), `pending` (known but not yet effective).

## Source types

`purchase`, `membership`, `admin`, `promotion`, `legacy`, `manual` —
with `source_id`/`source_provider` recording provenance. No
Whop-specific logic lives in the table or the service.

## Gating

`lib/commerce/gating.ts`:

- `requireEntitlement(key)` — THE centralized page gate. Checks are not
  scattered across components.
- Governed by `COMMERCE_GATING`:
  - **`off` (default)** — entitlements are recorded but not enforced.
    This is the explicit, documented development/test/migration bypass;
    flipping enforcement on is a deliberate launch step, not a deploy
    side effect.
  - **`on`** — paid features require the entitlement; unentitled
    signed-in users land on `/dashboard/account?access=required` with
    recovery guidance.
- Never gated: marketing pages, sign-in/up, legal pages,
  `/welcome/founder` (purchase-complete), the webhook endpoint, and the
  health endpoint.
- Decisions read the local `entitlements` table only — no provider call
  on any page load.

## Existing users / migration policy

Flipping `COMMERCE_GATING=on` must not lock out pre-commerce accounts.
The policy: run `npm run migrate:legacy` (dry-run by default; lists
affected users; `--confirm` to apply), which grants `legacy_access`
with `source_type = legacy` and an audit row per user. It deliberately
does **not** grant `founder_access` — paid status is never silently
handed to every Clerk account. Individual internal accounts that should
have Founder-equivalent access get it explicitly via the admin grant
action with a reason.
