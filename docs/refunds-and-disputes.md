# Refunds and Disputes

Processing lives in `lib/commerce/commerce-service.ts`
(`processRefundEvent` / `processDisputeEvent`); every transition is
idempotent, audited, reversible where honesty allows, and **never
deletes user content** (tested).

## Refunds

Verified `refund.created|updated` events with `status: succeeded`:

| Case                                                       | Purchase             | Entitlement                                                                                                                                                                                    |
| ---------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Full** (amount ≥ purchase amount)                        | `refunded`           | `revoked`, reason "full refund … (policy default; admin restore available)"                                                                                                                    |
| **Partial**                                                | `partially_refunded` | **unchanged** — flagged for human review (`refund.partial.needs_review` audit; surfaced on the admin overview). The meaning of a partial refund is a business judgment, never guessed in code. |
| Refund not (yet) succeeded (`pending`/`failed`/`canceled`) | unchanged            | unchanged — bookkeeping audit only                                                                                                                                                             |
| Refund referencing an unknown payment                      | —                    | `refund.orphan` audit; reconciliation pulls the payment later                                                                                                                                  |

The refund _policy_ (how many days, who qualifies) is a published
business policy, not code: no refund-window number exists anywhere in
the application (`docs/phase-8-commerce-entitlements.md` → refund
policy architecture). Code only reacts to refunds Whop actually
processed. Admin override (restore with reason) is always available.

## Disputes

| Event state                                                 | Purchase            | Entitlement                                                                   |
| ----------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------- |
| Opened (`needs_response`, `under_review`, warning variants) | `disputed`          | `inactive` — **suspended**, deliberately not revoked                          |
| Resolved **won**                                            | back to `succeeded` | restored via recompute                                                        |
| Resolved **lost**                                           | `reversed`          | `revoked` with reason                                                         |
| Resolved `closed` / `warning_closed` (no explicit winner)   | `reversed`          | `revoked` — restoration stays a reviewed admin decision, not an automatic one |

Nothing in the dispute path is irreversible: suspension is a status,
restore/recompute exists, admin restore exists, and customer data —
including all books and manuscripts — is never touched.

## Order independence

Refund and dispute processors look up the purchase by provider payment
id and set explicit statuses (bypassing the webhook rank guard, which
exists to stop _stale payment events_ from regressing state). A
redelivered refund converges on the same row; a dispute-resolution
arriving before the dispute-open still ends in the resolved state
because each event carries its own truth.
