# Backup and Recovery

Posture review for the production database (Neon) and file storage
(Vercel Blob). **Do not assume backups exist** — verify each item in
the live consoles; plan tiers change capabilities.

## What must be recoverable

1. **PostgreSQL database** — all user content (projects, manuscripts,
   chapters, launch plans) AND all commerce state (purchases,
   entitlements, events, audit). Losing commerce state loses the
   record of who paid.
2. **Export blobs** (Vercel Blob) — generated DOCX/PDF files.
   Regenerable from the database, so they are convenience copies, not
   the system of record.
3. **Configuration** — environment variables (Vercel project
   settings) and the Whop/Clerk dashboard configuration. Keep an
   offline inventory of WHICH variables exist (never the values in a
   repo).

## Neon capabilities (verify on the current plan)

- Neon keeps a **point-in-time restore (PITR) history window**
  (plan-dependent — check Settings → Storage; free tiers have short
  windows, paid tiers configurable up to ~30 days). Confirm the
  window meets the business RPO before launch.
- **Branching**: a restore is performed by creating a branch at a
  timestamp/LSN — the primary is never overwritten in place. Recovery
  = branch at T, verify, then either promote the branch's connection
  string into Vercel or copy data forward.
- RPO assumption: seconds-to-minutes within the PITR window (WAL
  based). RTO assumption: minutes — branch creation is fast; the slow
  part is verification and connection-string rollout. Both are
  assumptions to validate in the test-restore below.

## Additional safety net

Neon PITR is the primary mechanism. For an offline copy independent of
the provider, schedule a periodic `pg_dump` (e.g. weekly, retained
externally):

```
pg_dump "$DATABASE_URL" --format=custom --file=pageturner-$(date +%F).dump
```

Store dumps encrypted, outside Neon and outside the repo. This is an
operational runbook step — deliberately not automated by application
code.

## Test-restore procedure (run once before launch, then quarterly)

1. In Neon, create a branch from a timestamp ~1 hour ago.
2. Point a local `.env` at the branch; run
   `npm run typecheck && TEST_DATABASE_URL=<branch> npm run test` or a
   manual smoke check (`select count(*) from projects;`).
3. Verify a known project and a known entitlement row exist.
4. Delete the branch. Record the date and duration.

## Incident checklist

1. Stop writes if corruption is spreading (pause the Vercel
   deployment).
2. Identify the last-known-good timestamp (audit rows and
   `commerce_events.received_at` help bracket it).
3. Neon: branch at that timestamp; verify on the branch.
4. Swap `DATABASE_URL` in Vercel to the branch; redeploy.
5. Reconcile commerce drift: run admin reconciliation — Whop is the
   source for anything that happened after the restore point, and
   webhook redelivery + reconciliation will re-ingest it idempotently.
6. Post-incident: record cause, data loss window, and fixes here.

## Explicit non-actions

Nothing in the application deletes or restores production data
automatically. Restores are human, console-driven operations.
