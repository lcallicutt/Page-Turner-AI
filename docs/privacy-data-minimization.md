# Privacy and Data Minimization (Commerce)

The rule: persist only what identity matching, purchase verification,
access decisions, support, refund/dispute handling, audit, and
reconciliation actually need.

## What IS stored

| Data                                                          | Where                                    | Why                                                           |
| ------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------- |
| Provider ids (payment/product/plan/membership/customer/event) | commerce_* tables                        | verification, idempotency, reconciliation                     |
| Normalized purchase email + optional display name             | commerce_customers                       | identity matching only                                        |
| Amounts (minor units), currency, statuses, timestamps         | purchases/memberships/ref dispute fields | verification, support, refunds                                |
| Redacted event payloads (zod-parsed whitelist)                | commerce_events.payload_json             | replay/retry, debugging, audit                                |
| Affiliate/referral **identifiers** from payment metadata      | purchase metadata                        | attribution display only — commissions stay Whop's accounting |
| Safe audit summaries (ids + statuses + reasons)               | commerce_audit_events                    | operational audit                                             |

## What is NEVER stored

Card PAN/last4/brand/fingerprints, CVC, bank account numbers, billing
or shipping addresses, identity-verification documents, tax IDs, risk
scores/signals, license keys, Whop manage URLs, API keys, webhook
secrets. Enforcement is structural, not procedural: the zod schemas in
`lib/commerce/providers/whop/schemas.ts` list only the fields
processors read, and zod strips everything else before persistence —
so a payload containing card metadata is redacted by construction
(tested). Unknown event types keep only `{id, type}`.

## Logging

Name-only error logging throughout (`logCommerceSafely`); webhook
bodies, headers, and secrets are never logged. Audit summaries are
composed from known-safe fields.

## Retention decision

Redacted event payloads are retained indefinitely for now: they are
already minimized, they are the replay source for admin retries, and
they are the audit trail for payment disputes. Revisit if volume or
regulation demands; deletion would be an operational runbook step, not
application logic. Documented here as the explicit decision the schema
comment defers to.

## User-facing exposure

Buyers see their own purchases (product, amount, status, date) and
entitlement status — never provider customer ids, webhook state, or
other buyers' anything. Claim failures are uniform not-founds
(`docs/purchase-claiming.md`).
