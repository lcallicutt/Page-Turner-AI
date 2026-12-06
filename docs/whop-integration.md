# Whop Integration

The official TypeScript SDK (`@whop/sdk`, the only dependency Phase 8
adds) is used exclusively inside `lib/commerce/providers/whop/`.

## Commercial context

- Whop business: **PageTurner AI** (legal entity LDC Digital Solutions
  LLC).
- Product: **PageTurner AI Founder Bundle**, **$47 USD one-time**,
  currently **private** while integration is verified. ~10% product
  affiliate rate configured on Whop's side. No Whop community/content/
  course apps — PageTurner AI itself is the product experience; Whop is
  the commerce layer only.
- A possible future ~$67 retail price is business context, **not** an
  entitlement rule anywhere in code. No scarcity or urgency is
  fabricated; no Founder quantity cap is assumed.

## Identifier model (validated against @whop/sdk 0.0.42)

| Object         | Prefix  | Local use                                                                                 |
| -------------- | ------- | ----------------------------------------------------------------------------------------- |
| Company        | `biz_`  | `WHOP_COMPANY_ID` (sandbox script connectivity check)                                     |
| Product        | `prod_` | `WHOP_FOUNDER_PRODUCT_ID` → `commerce_products.provider_product_id` — the recognition key |
| Plan (pricing) | `plan_` | optional `WHOP_FOUNDER_PLAN_ID`; `plan_type` is `'one_time' \| 'renewal'`                 |
| Payment        | `pay_`  | `commerce_purchases.provider_payment_id`                                                  |
| Membership     | `mem_`  | `commerce_memberships.provider_membership_id`                                             |
| User (buyer)   | `user_` | `commerce_customers.provider_customer_id`                                                 |

The **product** is the sellable object; **plans** carry pricing and the
one-time/recurring distinction. Whop issues membership objects even for
one-time products — see `docs/founder-access.md` for why Founder access
is granted from the successful _payment_, not membership state.

## Client factory

`lib/commerce/providers/whop/client.ts`:

- `createWhopClient()` — requires `WHOP_API_KEY`; explicit `baseURL`
  from `WHOP_ENVIRONMENT` (`sandbox` → `https://sandbox.whop.com/api/v1`,
  `production` → `https://api.whop.com/api/v1`), overridable with
  `WHOP_BASE_URL`.
- `createWhopWebhookVerifier()` — needs only `WHOP_WEBHOOK_SECRET`, so a
  deployment that only receives webhooks works without API credentials.
- Missing configuration throws typed `CommerceError("not-configured")`
  at call time; builds, tests, and non-commerce pages never require
  credentials.

## Data flow

- **Webhooks** (`docs/whop-webhooks.md`) are the fast path.
- **Reconciliation** (`docs/reconciliation.md`) is the correctness path.
- SDK responses and webhook payloads pass through the same zod schemas
  (`schemas.ts`) before mapping (`mapper.ts`) — drifted API shapes
  become typed `invalid-payload` errors, never silent bad data.

## Amounts

Whop reports decimal major units (`47` = $47.00); local storage is
integer minor units (`4700`). `toMinor` rounds at two decimals — exact
for USD, the only Founder currency. The charged amount always comes
from the verified provider payload; client-supplied prices are never
trusted.

## What is deliberately NOT integrated

Embedded checkout (external checkout page is the Phase 8 flow), Whop
apps, affiliate payout accounting (Whop's job — only attribution
identifiers are stored), making the product public (a manual Whop
dashboard decision after `docs/first-paid-customer.md` passes), and any
AI-credit or monthly products (architecture is ready; no product is
created automatically).
