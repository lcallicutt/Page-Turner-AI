# AI Allowance and Commerce

Phase 8 wires the existing AI usage system to entitlements without
replacing it. The month-period counter, atomic slot reservation, and
failure refunds from Phase 3 are untouched; only **limit resolution**
changed (`lib/ai/usage-service.ts`).

## Resolution order

`resolveAllowanceBreakdown(userId)` →

1. **Per-user override** — `user_access.ai_monthly_limit` when > 0
   (admin-set; support escalations).
2. **Entitlement allowance** — the largest `default_ai_allowance`
   among the user's ACTIVE entitlements' definitions. For
   `founder_access` that value is the configured
   `FOUNDER_MONTHLY_AI_ALLOWANCE` (a business decision — unset means
   the entitlement adds no allowance; code never invents a number).
   An entitlement can only raise the base, never reduce it below the
   default.
3. **Environment default** — `AI_MONTHLY_DEFAULT_LIMIT` (50).

Plus, **additively**: the net of non-expired `ai_credit_ledger` deltas.

```
effectiveLimit = base + max(sum(non-expired credit deltas), 0)
```

There is no representation of "unlimited" anywhere in this computation
(tested: the effective limit is always a finite integer).

## Units

One unit = one generation request (the existing model — a "slot").
Display grouping by kind bucket (`GENERATION_WEIGHTS`) is unchanged.
`ai_credit_ledger.credit_unit` is `"generation"`; a future refinement
to weighted credits would add a unit value, not a new system.

## The credit ledger

Append-only (`ai_credit_ledger`): corrections are opposite-delta rows
(`adjustment`, `refund_reversal`), never updates. Sources:
`monthly_allowance`, `purchase`, `admin`, `promotion`, `adjustment`,
`refund_reversal`. Optional `expires_at` — expired rows stop counting
(tested).

**Future AI credit packs** (no Whop product exists yet, deliberately):
a credit-pack purchase will flow through the identical commerce
pipeline — verified payment → product mapped with
`product_type: ai_credit_pack` → processor writes a ledger row → the
allowance rises additively. Architecture is ready; activation is a
product-mapping row, not a code change.

## Account UI

The account page shows the effective allowance and its origin
("from your plan" when entitlement-derived, "+N extra credits" when a
positive ledger balance exists), fed by `resolveAllowanceBreakdown`.
