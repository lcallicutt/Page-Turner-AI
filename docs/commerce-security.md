# Commerce Security Review

Focused review of the Phase 8 attack surface. Each item: the control,
where it lives, and how it is tested.

## Webhook surface

- **Signature verification** — official SDK Standard Webhooks HMAC over
  the RAW body, before any parse (`providers/whop/webhook.ts`). Invalid
  → 401, generic message, nothing stored. Tested with valid, tampered,
  missing, and wrong-secret signatures (unit + integration + e2e), and
  break-tested (verification removed → tests fail).
- **Replay** — redelivered event ids return 200 duplicate without
  reprocessing; `payload_hash` detects id reuse with different content.
  Break-tested (idempotency removed → double-grant test fails).
- **Idempotency** — DB-level `(provider, provider_event_id)` unique;
  entitlement grants upsert on `(user, key)`.
- **Raw body handling** — `request.text()` first; JSON.parse only after
  verification; zod after that. Malformed-but-signed → 400 typed.
- **Availability without auth** — the route needs no session (e2e:
  reachable signed-out, still 401 unsigned); middleware protects
  everything else.
- **Error opacity** — no stack traces or internals in any response
  (e2e-asserted); processing failures return 500 for provider retry.

## Authorization

- **Admin** — server-side `ADMIN_CLERK_USER_IDS` only; page guard +
  action guard (defense in depth); non-admin action calls refused
  (tested), admin routes redirect (e2e), break-tested (guard removed →
  fails).
- **User surfaces** — account/claim pages behind the session middleware;
  claim service re-authenticates and re-derives verified emails
  server-side.
- **Gating** — `requireEntitlement` centralized; reads local DB only
  (break-test: an entitlement check calling the provider would fail the
  "no provider calls" design test); explicit `COMMERCE_GATING` switch.

## Identity and claims

- **Matching** — verified-email-only, single-candidate-only; unverified
  and multi-account cases never match (tested; break-tested).
- **Claim race** — transaction + row locks + guarded NULL→id update;
  concurrent claims have exactly one winner (tested).
- **IDOR** — claims and listings compare against server-derived
  verified emails; foreign purchases yield uniform not-founds; error
  text never echoes target emails (tested).

## Data integrity

- **Product mapping** — provider-id-only recognition (tested against a
  same-name-same-price impostor; break-tested).
- **Prices** — always from verified provider payloads; client-supplied
  amounts do not exist in any code path.
- **Checkout redirect** — `/welcome/founder` reads no query params;
  `?paid=true` renders the same pending state (e2e). No grant path
  exists from any redirect.
- **Out-of-order events** — rank-guarded upserts; stale events cannot
  regress state (tested).
- **DB constraints** — unique keys on every provider identity;
  FKs `set null`/`cascade` reviewed in migration verification.

## Refunds / disputes

- Full refund revokes (reversibly, with audit); partial refund flags
  for review — break-tested that it does NOT silently revoke; disputes
  suspend rather than destroy; no path deletes user content (tested
  both for refund and revocation).

## Secrets and logging

- Secrets only in env vars; grep-verified none committed; health
  endpoint booleans-only (e2e asserts no `whsec|sk_|api_key|biz_`);
  name-only error logging; redacted payload persistence
  (`docs/privacy-data-minimization.md`); break-tested that webhook
  secret never reaches logs.

## Environment separation

- Sandbox/production selected by `WHOP_ENVIRONMENT` with separate
  credentials (`docs/whop-sandbox.md`); the sandbox script refuses
  production without an explicit flag; missing credentials fail typed
  and graceful, never crash public pages (tested).

## URL and redirect hygiene

- The only outbound commerce URL is the checkout CTA from
  `NEXT_PUBLIC_FOUNDER_CHECKOUT_URL` (config, not user input — no open
  redirect surface). Launch-profile URLs from earlier phases keep their
  https-only credential-free validation. CSP/security headers unchanged
  from `next.config.ts`; no inline script was added.
