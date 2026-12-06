# First Paid Customer Workflow

The gate between "code complete" and "product public". Work through it
in order; the Whop product stays **private** until every box is
checked, and visibility is a manual Whop dashboard decision — nothing
in this codebase changes it.

## Configuration

- [ ] 1. Whop product remains private (verify in the Whop dashboard).
- [ ] 2. Production `WHOP_API_KEY` configured in Vercel (Production
      scope only).
- [ ] 3. Production `WHOP_COMPANY_ID` configured.
- [ ] 4. Production `WHOP_WEBHOOK_SECRET` configured (from the
      production webhook endpoint).
- [ ] 5. `WHOP_FOUNDER_PRODUCT_ID` set to the real Founder Bundle
      `prod_…` id; Founder mapping seeded and visible at
      `/dashboard/admin/commerce/products`.
- [ ] 6. Webhook endpoint deployed and reachable:
      `https://<domain>/api/webhooks/whop` (health endpoint green).

## Sandbox proof (docs/whop-sandbox.md)

- [ ] 7. Webhook signature test passes: Whop's dashboard test delivery
      is accepted; a hand-altered replay is rejected 401.
- [ ] 8. Sandbox checkout purchase completes.
- [ ] 9. Sandbox `payment.succeeded` grants the entitlement (visible in
      admin → entitlements).
- [ ] 10. Sandbox refund handling passes (full refund → revoked;
      visible in audit).
- [ ] 11. Sandbox dispute simulation handled, if the sandbox supports
      disputes (else: integration tests stand as the evidence — note it).
- [ ] 12. `npm run test:whop-sandbox` passes against sandbox.

## Production flow rehearsal (product still private)

- [ ] 13. Production checkout tested safely (private product, own
      purchase; refund it afterward through Whop).
- [ ] 14. Signup flow tested (new Clerk account, email verified).
- [ ] 15. Existing-account flow: purchase email = verified account
      email → auto-match grants without any manual step.
- [ ] 16. New-account unmatched flow: purchase with an email no account
      has → purchase visible as claimable after signup + verification.
- [ ] 17. Purchase-claim flow tested end to end from
      `/welcome/founder` → sign-up → verify email →
      `/dashboard/account/purchases` → Connect.
- [ ] 18. Founder entitlement visible on `/dashboard/account`.
- [ ] 19. AI allowance visible and equal to
      `FOUNDER_MONTHLY_AI_ALLOWANCE` (set it first — it is a business
      decision with no code default).
- [ ] 20. Secure export/download still works for the entitled account.

## Business readiness

- [ ] 21. Legal pages reviewed by a human (terms, privacy, refund
      policy, Founder terms — `docs/phase-8-commerce-entitlements.md`
      flags the items needing final legal review).
- [ ] 22. Support process ready (who answers, where Whop messages
      land, expected response time).
- [ ] 23. Refund process ready (who approves, how it's issued in Whop,
      what happens to access — `docs/refunds-and-disputes.md`).
- [ ] 24. Product demo video added to the Whop sales page.
- [ ] 25. Whop sales page copy reviewed (honest, no invented scarcity,
      no "lifetime" unless the business defines it).
- [ ] 26. Checkout redirect enabled in Whop →
      `https://<domain>/welcome/founder`.

## Go

- [ ] 27. Whop product made public (manual dashboard action).
- [ ] 28. First purchase monitored manually: watch
      `/dashboard/admin/commerce/events` for the payment events.
- [ ] 29. Payment and entitlement cross-checked (admin purchases +
      entitlements pages agree with the Whop dashboard).
- [ ] 30. Customer can sign in and create their first book.
- [ ] 31. Activity/error logs reviewed after the first day; run one
      reconciliation and confirm `in_sync`.
