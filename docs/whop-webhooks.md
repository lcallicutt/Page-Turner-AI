# Whop Webhooks

Inlet: `POST /api/webhooks/whop` (`app/api/webhooks/whop/route.ts`).
Necessarily unauthenticated — Whop is the caller — so its gate is
**signature verification over the raw body**, before any parsing.

## Pipeline

1. **Raw body first.** The route reads `request.text()`; no framework
   parsing precedes verification.
2. **Verify.** The provider adapter calls the official SDK's
   `webhooks.unwrap(rawBody, { headers })` (Standard Webhooks HMAC,
   `WHOP_WEBHOOK_SECRET`, API version v1 envelopes). Any failure →
   401 `Invalid signature`; nothing stored, nothing reflected back.
3. **Parse + redact.** The envelope and family-specific `data` are
   zod-parsed. The schemas list ONLY fields processing reads, and zod
   strips unknown keys — so the parsed result doubles as the
   **redacted payload** persisted to `commerce_events.payload_json`.
   Card metadata, billing/shipping addresses, risk signals, license
   keys, and manage URLs never reach the database (tested).
4. **Persist first.** The event row is inserted with
   `(provider, provider_event_id)` unique + a SHA-256 `payload_hash` of
   the raw body. A redelivery of a terminal (processed/ignored) event
   returns 200 `{duplicate: true}` without reprocessing.
5. **Process.** Family processors run (below). Success → `processed`;
   deliberate no-op → `ignored`; failure → `failed` with a safe error
   name, HTTP 500 so Whop retries, and the row available for admin
   retry.

## Supported events

`payment.created|pending|succeeded|failed`,
`membership.activated|deactivated|cancel_at_period_end_changed`,
`refund.created|updated`, `dispute.created|updated`.

Unknown/unrelated event types (Whop sends many) persist with
`kind: "unknown"`, keep only `{id, type}` (no payload data), are marked
`ignored`, never crash the endpoint, and never grant access.

## Ordering and replay safety

Whop does not guarantee event order. Every processor is a
**current-state upsert keyed by provider ids**:

- The payload's own state wins over the event name — a redelivered
  `payment.succeeded` for a since-refunded payment maps to `refunded`.
- Purchase status updates are **rank-guarded** (pending < failed <
  succeeded < partially_refunded < disputed < refunded < reversed), so
  a stale `payment.created` can never downgrade a succeeded purchase.
- `membership.activated` before `payment.succeeded` creates rows the
  payment fills in later (tested).
- Link columns (customer/product/user) fill in via `COALESCE` and never
  null out; a claimed purchase's user link is never overwritten by an
  event.
- Entitlement grants are upserts on `(user, key)` — no duplicate grant
  is possible from any replay pattern.

## Processor summaries

- **payment.\***: upsert customer → safe auto-match
  (`docs/customer-matching.md`) → resolve product by provider id →
  upsert purchase → if succeeded + mapped + matched, grant the mapped
  entitlement. Unmatched buyers stay pending/claimable.
- **membership.\***: upsert membership state. Recurring + mapped +
  matched: active grants (with `ends_at`), deactivation recomputes with
  paid-through retention. One-time (Founder): records state only —
  never revokes (`docs/founder-access.md`).
- **refund.\*** / **dispute.\***: `docs/refunds-and-disputes.md`.

Every processor records a `commerce_audit_events` row with a safe
summary (ids and statuses only).

## Configuring the webhook at Whop

Create the webhook endpoint in the Whop dashboard (Developer →
Webhooks) pointing at `https://<your-domain>/api/webhooks/whop`,
subscribe to the event types above, and copy the endpoint's signing
secret into `WHOP_WEBHOOK_SECRET`. Sandbox and production use separate
endpoints and separate secrets (`docs/whop-sandbox.md`).
