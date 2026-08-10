# Deployment (Vercel)

## One-time setup

1. **Import the repo** at [vercel.com/new](https://vercel.com/new) →
   select `lcallicutt/Page-Turner-AI`. Framework preset: **Next.js**
   (auto-detected; no custom build settings needed — `npm run build`).
2. **Environment variables** (Production and Preview):
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`
   - `DATABASE_URL` (Neon pooled connection string)
   - the four `NEXT_PUBLIC_CLERK_*_URL` route variables from `.env.example`
   - `ANTHROPIC_API_KEY` (server-side secret; required for AI features) and
     optionally `ANTHROPIC_MODEL`, `AI_DEFAULT_MAX_TOKENS`,
     `AI_REQUEST_TIMEOUT_MS`, `AI_MONTHLY_DEFAULT_LIMIT` — see
     `docs/environment-variables.md`. Leave `AI_PROVIDER` unset (defaults to
     `anthropic`); `mock` is for tests/dev only.
3. **Clerk**: in the Clerk dashboard, add your Vercel domains (production
   and `*.vercel.app` previews) to the allowed origins, and use a
   _production_ Clerk instance + keys for the production environment.
4. **Neon**: create a database branch per environment if desired (Neon's
   Vercel integration can automate preview-branch databases).
5. **Migrations**: run `npm run db:migrate` against the target
   `DATABASE_URL` before (or immediately after) the first deploy, and on
   every deploy that includes new files in `db/migrations/`.

### Commerce (Phase 8)

Set the commerce variables per environment (`docs/environment-variables.md`):
sandbox Whop credentials in Preview, production credentials in
Production, separate webhook endpoints/secrets per environment
(`docs/whop-sandbox.md`). `COMMERCE_GATING` stays `off` until the
launch step in `docs/production-go-live.md`. The webhook URL to
configure at Whop is `https://<domain>/api/webhooks/whop`; the health
probe is `GET /api/health`.

## Per-deploy checklist

- [ ] `npm run build` passes locally (it is also what Vercel runs)
- [ ] New env vars documented in `.env.example` and set in Vercel
- [ ] New migrations applied to the target database
- [ ] `/` renders, `/sign-in` renders, `/dashboard` redirects when signed out
- [ ] No secrets in the repository (only `.env.example` placeholders)

## Preview deployments

Every push to a branch (including `feature/phase-1-foundation`) gets a
preview URL automatically once the repo is imported. Previews use the
Preview-scoped env vars — point them at a **dev** Clerk instance and a
non-production Neon branch.

## Notes

- The app does not depend on any local-only files at runtime; everything it
  needs is in the repo or env vars.
- Security headers are set centrally in `next.config.ts`.
- `E2E_TESTING` must never be set in any Vercel environment.
