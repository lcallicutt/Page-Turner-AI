# Reconciliation

Webhooks are fast notifications; reconciliation is the correctness
mechanism (`lib/commerce/reconciliation-service.ts`). Admin-triggered
from `/dashboard/admin/commerce/reconciliation` (never automatic per
request; the same entry point suits a future scheduled job).

## What a run checks

1. **Product mappings** — each mapped product still resolves at the
   provider (`drift_found → flagged_for_review` when it doesn't;
   `last_synced_at` stamped when it does).
2. **Recent provider payments** (newest `limit`, default 50) — each is
   upserted through the SAME pipeline as webhooks (customer upsert →
   safe auto-match → product resolution → rank-guarded purchase
   upsert). Findings: `missing_local → created` (a payment every
   webhook missed), `drift_found → updated` (status differs),
   `in_sync → none`.
3. **Entitlements** — every user touched by step 2 is recomputed
   (`recomputeEntitlementsForUser`); a repaired purchase repairs its
   entitlement (tested).
4. **Orphans** — succeeded, user-attached, mapped purchases with no
   entitlement row at all are flagged for review (not auto-fixed when
   a recorded revocation explains the gap).

## Records

Every run: a `commerce_reconciliation_runs` row (status `running` →
`completed` / `completed_with_warnings` / `failed`, counts, safe
summary) with per-record `commerce_reconciliation_items`
(resource type, provider id, local id, status, action, notes), plus a
`commerce_audit_events` entry.

## Safe to repeat

By construction: every repair is the same idempotent, provider-id-keyed
upsert the webhook path uses, so a second run over unchanged state
reports `in_sync` everywhere and changes nothing (tested — no
duplicate purchases, counts stable).

## Failure behavior

Provider fetch errors mark individual items `error` and the run
`completed_with_warnings`; a run-level crash marks the run `failed`.
Nothing destructive exists in the path — reconciliation only creates,
updates toward provider truth, or flags.
