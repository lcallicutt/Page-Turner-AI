# Phase 8 Entry Audit — Commerce, Entitlements, Whop Integration

Recorded before any Phase 8 change, on branch
`feature/phase-8-commerce-entitlements`, cut from `develop`.

## Starting state

- **Working tree**: clean before branching.
- **Branch**: `develop`, up to date with `origin/develop`.
- **Phase 7 merged**: yes — PR #9 merged as `f3252d0` ("Merge pull request
  #9 from lcallicutt/feature/phase-7-launch-planning").
- **develop HEAD at entry**: `f3252d009d64e2ce15e737fd5c4f8285312184b9`.

## Baseline verification (all run at the recorded HEAD)

| Check                  | Result                                                      |
| ---------------------- | ----------------------------------------------------------- |
| `npm run format:check` | clean                                                       |
| `npm run lint`         | clean                                                       |
| `npm run typecheck`    | clean                                                       |
| `npm run test`         | **724 passed** (46 files, 0 failures) against real Postgres |
| `npm run test:e2e`     | **113 passed, 29 skipped** (credential-gated; documented)   |
| `npm run build`        | clean (Turbopack production build)                          |
| Migrations             | 12 files (`0000`–`0011`)                                    |
| Tables                 | 57 (full chain applied to the disposable test database)     |
| `npm audit`            | 11 vulnerabilities (4 moderate, 7 high) — all preexisting   |
| Secrets committed      | none (grep for live-key patterns over the tree is clean)    |

The 29 Playwright skips are the signed-in journeys that require a real
Clerk test instance (`docs/testing.md`). The audit findings are the
sharp/libvips advisory chain (CVE-2026-33327/-33328/-35590/-35591)
inherited through Next.js image tooling; the count moved from 9 to 11
since Phase 7 purely from advisory-database updates — the lockfile is
unchanged.

## Architecture facts Phase 8 builds on

### Authentication and identity

- Clerk (`@clerk/nextjs` 7.x) with `clerkMiddleware` in `middleware.ts`;
  protected matchers cover `/dashboard(.*)` and the API namespaces.
  `E2E_TESTING=1` swaps in a hermetic middleware that enforces the same
  gates without contacting Clerk (never set in production).
- `lib/auth/require-user.ts` (`requireAuth` → redirect),
  `lib/auth/current-user.ts` (`getCurrentUserId` — the only sanctioned
  owner-id source), `lib/auth/sync-user.ts` (lazy idempotent upsert of the
  local `users` row on dashboard requests; no Clerk webhook today).
- `users` stores `clerk_user_id` (unique), `email` (indexed, synced from
  Clerk's primary address — **verification status is not stored locally**;
  Phase 8 matching must consult Clerk for verified-email facts or record
  them explicitly).

### Existing access/usage model (critical for Phase 8)

- **`user_access` already exists** (Phase 1): `access_level` enum
  (`free` | `founder`), `founder_status` boolean, `ai_monthly_limit`
  integer override (0 = "no override"), `access_expires_at`. It has
  never been commerce-driven; every user gets a default `free` row.
- AI allowance: `lib/ai/usage-service.ts` — one `ai_usage_periods` row per
  user per UTC calendar month; slots reserved atomically
  (guarded UPDATE), released on provider failure.
  `resolveMonthlyLimit(userId)` = per-user `user_access.ai_monthly_limit`
  override when > 0, else env `AI_MONTHLY_DEFAULT_LIMIT` (default 50).
  A code comment explicitly defers entitlement gating to a later
  payments phase — **this is the sanctioned integration point**.
- Usage is weighted by _kind bucket_ for display only
  (`GENERATION_WEIGHTS`); the counter itself is one slot per request.

### Authorization patterns

- Ownership as WHERE clause everywhere; foreign rows 404 identically to
  missing rows ("safe not-found").
- Server actions return `ActionResult<T>`; errors logged name-only via
  the `logSafely` convention.
- **No admin role framework exists** — nothing in code distinguishes an
  admin. Phase 8 must build the smallest safe server-side mechanism.
- Resource Vault (`lib/resources.ts`) is a static definition list; all six
  resources are `available` behind the dashboard auth gate — there is no
  per-resource entitlement check today.

### Routes and UI

- `app/(marketing)`: `/`, `/features`, `/pricing`, `/faq`, `/terms`,
  `/privacy` — public. **No refund policy page exists.**
- `app/(auth)`: Clerk sign-in/sign-up.
- `app/dashboard`: projects, resources, account (`/dashboard/account`,
  `/dashboard/account/usage`).
- API: `app/api/{projects,chapters,sections,exports}` — all
  session-gated. **No webhook endpoints exist; no unauthenticated API
  routes exist.** The middleware matcher runs Clerk on all `/api` routes
  but only _protects_ the listed namespaces — a future
  `/api/webhooks/whop` must be excluded from protection while keeping its
  own signature verification.
- **No health endpoint exists.**

### Environment validation

- `lib/env.ts`: lazy zod schemas per concern (server, client, AI) so
  build/lint/typecheck/tests never demand production credentials. The
  established pattern for Phase 8: a separate lazily-validated commerce
  schema that fails gracefully when absent.

### Activity logging / observability

- `project_activities` records per-project author-visible events (21
  launch types added in Phase 7). There is **no operational/audit log**
  separate from project activity, and no error-tracking vendor — logging
  is name-only `console.error` by convention.

### Database

- Drizzle ORM; Neon WebSocket `Pool` driver in production, node-postgres
  in tests. Migrations via drizzle-kit (`db/migrations/`), snapshot
  metadata in `db/migrations/meta/`.
- 57 tables; enums extended additively via `ALTER TYPE` in prior phases.

### Dependencies

- No payment or commerce SDK of any kind is installed. `@whop/sdk` is a
  new dependency for Phase 8 (the only planned addition).

### Deployment

- Vercel + Neon + Clerk (`docs/deployment.md`); security headers in
  `next.config.ts`; migrations run manually per deploy. **No documented
  backup/recovery posture** — Phase 8 adds `docs/backup-and-recovery.md`.

## Commercial context recorded at entry

- Whop business "PageTurner AI" (legal entity LDC Digital Solutions LLC)
  exists; product "PageTurner AI Founder Bundle", **$47 one-time,
  currently private**, ~10% affiliate rate, no Whop apps, checkout
  redirect not yet enabled. A possible future $67 retail price is
  business context only — **not** an entitlement rule.

## Phase 8 constraints affirmed

- Whop is the commerce layer, never the authorization system; the local
  database is canonical. No per-request Whop calls.
- Provider-neutral entitlements; only the Whop provider module may import
  `@whop/sdk`.
- Normal tests never hit Whop; sandbox verification is a separate manual
  script.
- The Whop product stays private; visibility is a manual dashboard
  decision outside this codebase.
- Nothing in Phase 8 deletes user content for any commerce reason.
