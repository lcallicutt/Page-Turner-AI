# Founder Access

The $47 one-time Founder Bundle purchase grants the `founder_access`
entitlement.

## Source of truth

Founder access derives from **a recognized successful one-time
payment**: a `commerce_purchases` row whose product maps (by provider
product id) to `founder_bundle`, with status `succeeded`, attached to a
Clerk user (auto-match or claim).

Whop also issues membership objects for one-time products (a
"completed" membership represents fully-paid one-time access). Those
rows are stored for reconciliation, but they are **not** the grant
source, and — decision, tested — **a generic membership deactivation
alone never revokes Founder access**. Only these paths change it:

| Trigger                                       | Effect on `founder_access`                                                                    |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Verified `payment.succeeded` (matched user)   | granted (`active`)                                                                            |
| Successful claim of an unmatched purchase     | granted (`active`)                                                                            |
| **Full refund** (verified, amount ≥ purchase) | `revoked`, reason recorded — policy default; admin restore available                          |
| **Partial refund**                            | unchanged; purchase flagged `partially_refunded` for human review — never a silent revocation |
| **Dispute opened**                            | `inactive` (suspended — reversible), purchase `disputed`                                      |
| Dispute resolved **for** the seller           | purchase back to `succeeded`; entitlement restored via recompute                              |
| Dispute resolved **against** the seller       | purchase `reversed`; entitlement `revoked`                                                    |
| Admin action (with reason)                    | grant / revoke / suspend / restore, audited                                                   |

## No time-based expiry

The Founder entitlement has no `ends_at`. It does not lapse because
time passes. (Marketing language: "lifetime access" is deliberately NOT
promised anywhere in code or legal copy unless the business explicitly
defines it — see `docs/phase-8-commerce-entitlements.md`, flagged for
business review.)

## Content is sacred

No refund, dispute, cancellation, or revocation path deletes or
modifies user-created content — books, projects, manuscripts, exports
all survive (tested: content intact after full refund and after
revocation). Access restriction and data deletion are separate
concerns; nothing in Phase 8 implements deletion.

## AI allowance

`founder_access` carries the configured
`FOUNDER_MONTHLY_AI_ALLOWANCE` (`docs/ai-allowance-commerce.md`).
Unset means the entitlement adds no allowance — the business
configures the number; code never invents one and cannot express
"unlimited".
