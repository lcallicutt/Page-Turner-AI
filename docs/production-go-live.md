# Production Go-Live Checklist

The full operational review before commercial launch. Complements
`docs/first-paid-customer.md` (commerce-specific) — this is the whole
system. Nothing here is automated; destructive deployment actions do
not exist in this codebase by design.

## Infrastructure

- [ ] Vercel production project on the production domain, HTTPS only.
- [ ] Security headers verified on the deployed domain
      (`next.config.ts`).
- [ ] `E2E_TESTING` is NOT set in any Vercel environment.
- [ ] Preview deployments use dev Clerk + non-production Neon branches.

## Authentication (Clerk)

- [ ] Production Clerk instance with production keys.
- [ ] Production domain in allowed origins.
- [ ] Email verification required in the sign-up flow (matching and
      claiming depend on VERIFIED emails).
- [ ] `ADMIN_CLERK_USER_IDS` set to the operator's production Clerk id.

## Database (Neon)

- [ ] Production `DATABASE_URL` = Neon pooled endpoint.
- [ ] Migration chain `0000`–`0012` applied (`npm run db:migrate`).
- [ ] `seedEntitlementDefinitions` + Founder mapping seeded.
- [ ] Backup posture reviewed (`docs/backup-and-recovery.md`);
      restore procedure tested once on a branch.

## Storage

- [ ] `BLOB_READ_WRITE_TOKEN` set; exports stream through the
      ownership-checked route (private blobs).

## AI

- [ ] `ANTHROPIC_API_KEY` production key; `AI_PROVIDER` unset/anthropic.
- [ ] `AI_MONTHLY_DEFAULT_LIMIT` reviewed.
- [ ] `FOUNDER_MONTHLY_AI_ALLOWANCE` set (business decision).
- [ ] Anthropic spend alerting/limits configured in the Anthropic
      console.

## Commerce (Whop)

- [ ] Everything in `docs/first-paid-customer.md` items 1–12.
- [ ] `COMMERCE_GATING` decision made and set (`docs/entitlements.md`);
      if `on`, the legacy migration ran first (`npm run migrate:legacy`).
- [ ] `NEXT_PUBLIC_FOUNDER_CHECKOUT_URL` set to the Whop checkout link.

## Email / support

- [ ] Support inbox/channel monitored; Whop messages route somewhere a
      human reads.

## Legal

- [ ] Terms, Privacy, Refund Policy, Founder terms published and
      human-reviewed (flagged items in
      `docs/phase-8-commerce-entitlements.md`).

## Analytics / monitoring

- [ ] `/api/health` wired to an uptime monitor.
- [ ] Vercel log drains or dashboard alerts reviewed for the structured
      `[commerce]` log lines (webhook failures especially).
- [ ] Error-tracking decision recorded (none integrated — see
      Observability in `docs/phase-8-commerce-entitlements.md`; adding a
      vendor is a business approval, not a default).

## Security

- [ ] `npm audit` reviewed; no NEW findings vs the phase baseline.
- [ ] No secrets in the repository; all env vars only in Vercel.
- [ ] Admin routes verified inaccessible for a non-admin account in
      production.
- [ ] Webhook endpoint rejects an unsigned POST in production (curl).

## Backups

- [ ] `docs/backup-and-recovery.md` reviewed; recovery contacts and
      steps known.

## Customer support / first sale

- [ ] `docs/first-paid-customer.md` items 13–31 completed, in order.
