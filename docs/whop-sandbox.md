# Whop Sandbox

Sandbox comes first: production credentials are configured only after
the full flow passes in sandbox, and the Whop product stays private
until `docs/first-paid-customer.md` completes.

## Environment separation

|                           | Sandbox                                 | Production                     |
| ------------------------- | --------------------------------------- | ------------------------------ |
| `WHOP_ENVIRONMENT`        | `sandbox` (default)                     | `production`                   |
| API base                  | `https://sandbox.whop.com/api/v1`       | `https://api.whop.com/api/v1`  |
| Company                   | separate sandbox company (`biz_…`)      | the real PageTurner AI company |
| `WHOP_API_KEY`            | sandbox key                             | production key                 |
| `WHOP_WEBHOOK_SECRET`     | sandbox endpoint secret                 | production endpoint secret     |
| `WHOP_FOUNDER_PRODUCT_ID` | sandbox Founder-like product (`prod_…`) | the real Founder Bundle        |

**Never reuse production credentials in sandbox** (or vice versa). The
client factory selects the base URL from `WHOP_ENVIRONMENT`;
`WHOP_BASE_URL` exists only as an override if Whop's published
endpoints change.

## Creating the sandbox setup (Whop dashboard)

1. Create (or switch to) a **sandbox company** in the Whop developer
   dashboard.
2. Create a sandbox **API key** for it; set `WHOP_API_KEY`.
3. Create a **Founder-like product**: one-time plan, any test price;
   copy its `prod_…` id into `WHOP_FOUNDER_PRODUCT_ID`.
4. Create a **webhook endpoint** pointing at your deployment (or a
   tunnel for local dev): `https://<host>/api/webhooks/whop`,
   subscribed to the payment/membership/refund/dispute events; copy the
   signing secret into `WHOP_WEBHOOK_SECRET`.
5. Note the sandbox **checkout link** for the product for interactive
   purchase testing (sandbox checkout does not charge real money).

## Verification script

```
npm run test:whop-sandbox
```

(`scripts/whop-sandbox-check.ts`) — manual, read-only, never part of
the normal test suite, refuses to run against production without an
explicit `--allow-production` flag. It verifies: environment, API
connectivity, the mapped Founder product resolves, webhook-secret
readiness, and that payments are listable.

Interactive flows (sandbox checkout → `payment.succeeded` →
entitlement; failed payment; refund; membership events; dispute
simulation where the sandbox supports it) are exercised per the
checklist in `docs/first-paid-customer.md`, watching
`/dashboard/admin/commerce/events`.

## Normal tests

Automated tests never need any of this: `COMMERCE_PROVIDER=mock` runs
the entire pipeline — including real signature enforcement — without
credentials, network, or payments.
