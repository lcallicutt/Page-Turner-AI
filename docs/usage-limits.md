# AI Usage Limits

Monthly allowance for AI generations, designed so the $47 Founder Bundle
has a predictable cost ceiling.

## Model

- Every **successful** generation request — positioning, titles, full
  outline, or a single-chapter regeneration — consumes **one** slot.
- The allowance is **per calendar month (UTC)**; it resets on the first of
  the month. Unused slots do not roll over.
- Failed generations **release** their slot — authors are only charged for
  generations that produced something. "Failed" covers more than provider
  errors: an output that fails validation (an outline with no chapters) or
  cannot be persisted also refunds the slot, because the gateway validates
  and writes before marking the request succeeded. The converse also holds:
  once the content has been written the slot stays spent, even if recording
  the result afterwards fails, since the author keeps what was generated.
- Denied requests (limit reached, duplicate in flight) never consume a slot.
- A generation abandoned by a crashed process is reaped on the project's
  next attempt, and its orphaned slot is credited back to the month it was
  originally taken in.

## Limit resolution

1. `user_access.ai_monthly_limit` > 0 → that per-user override applies
   (support can raise a specific author's limit).
2. Otherwise → `AI_MONTHLY_DEFAULT_LIMIT` (default **50**).

A stored value of `0` means "no override", not "no access" — entitlement
gating (who may use AI at all) is a payments concern that arrives with the
Stripe phase.

## Enforcement

`ai_usage_periods` holds one row per user per month, created lazily on the
first generation of the month (`limit_at_period_start` snapshots the limit
for history). Reservation is a single guarded UPDATE:

```sql
UPDATE ai_usage_periods
SET request_count = request_count + 1
WHERE user_id = $1 AND period_start = $2 AND request_count < $limit
RETURNING request_count;
```

Because the check and the increment are one atomic statement, two
concurrent requests can never both take the last slot — verified by an
8-way concurrency race in `tests/integration/ai.integration.test.ts`.
Zero rows updated ⇒ the request is refused with the `usage-limit` error
(HTTP 429) _before_ any provider call is made.

Release (after a provider failure) decrements with a floor of zero and is
best-effort — it never masks the original error.

## Duplicate-request suppression

Independent of the monthly limit, at most one generation of a given kind
may be in flight per project, enforced by a partial unique index on
`ai_generations (project_id, kind) WHERE status = 'pending'`. A duplicate
submission gets a 409 and consumes nothing.

Because that lock lives in the database, a process that dies mid-generation
would otherwise hold it forever. The gateway therefore reaps rows still
`pending` after a full request timeout plus a margin before inserting a new
one — long enough that a genuinely in-flight generation is never cut short.

## Where users see it

- Every AI page shows a compact meter ("X of Y AI generations left this
  month") before any generate button.
- `/dashboard/account/usage` shows the current month plus past periods.
- When the limit is reached, generate buttons are disabled with an
  explanation, and the server refuses regardless of what the client shows.

## Configuration

| Variable                       | Default | Meaning                      |
| ------------------------------ | ------- | ---------------------------- |
| `AI_MONTHLY_DEFAULT_LIMIT`     | `50`    | Fallback monthly allowance   |
| `user_access.ai_monthly_limit` | `0`     | Per-user override (0 = none) |

## Phase 4: what counts, and what it is grouped as

Every request counts as one, whatever its size: a full chapter draft, a
single section, and a one-sentence grammar fix are each a single slot.

Because twenty generation kinds is more than an author wants to read,
`GENERATION_WEIGHTS` in `lib/ai/types.ts` groups them into five buckets —
`chapter`, `section`, `small-edit`, `review`, and `planning` — and
`getUsageBreakdown` reports this month's totals per bucket on the usage
page. The type requires every kind to have a weight, so a new kind cannot
silently fall out of the breakdown.

The breakdown counts successful and in-flight requests only. A failed
generation had its slot refunded, so including it would report usage the
author was never charged for.

The refund rule extends naturally to Phase 4: a chapter draft discarded
because the author edited mid-generation refunds its slot, because they
kept nothing from it. A draft that _did_ land does not refund, even if a
later step fails — they have the text.

The grouping also gives billing somewhere obvious to hang differential
pricing later without every caller learning a new vocabulary.

## Phase 5: a review can cost several requests

A manuscript review is batched when the book does not fit in one provider
request, and each batch is its own generation. A cross-chapter pass may
also digest every chapter first. So a single "review my book" can spend
several slots, and the UI says so before it runs and reports the pass
count afterwards.

Review and digest generations are weighted `review`, not `chapter`. A
review reads chapters; it does not write one, and an author looking at
"Full chapters: 14" when they had drafted four would reasonably conclude
the accounting was broken.

Launch generations (Phase 7) are weighted `launch` and appear on the
usage page as "Launch tools". Deterministic timeline generation and
checklist/readiness calculations never consume AI allowance, and every
manual launch workflow functions with the allowance exhausted or the
provider absent.
