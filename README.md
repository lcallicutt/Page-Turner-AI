# PageTurner AI

PageTurner AI is a guided ebook planning, writing, publishing, and launch
platform for creators, coaches, consultants, entrepreneurs, and first-time
authors. It walks you from a raw idea through book vision, reader avatar,
positioning, writing plan, and chapter outline — and pairs the writing workflow
with a protected **Resource Vault** of launch materials (planning workbook,
Canva cover pack, launch and KDP checklists, email swipe file, and a social
media launch pack). The initial paid offer is the **Founder Bundle** — a $47
one-time purchase.

## Technology stack

- **Next.js 15** (App Router, React Server Components) + **TypeScript**
- **Tailwind CSS 4** + **shadcn/ui**
- **Neon PostgreSQL** + **Drizzle ORM**
- **Clerk** authentication
- **Anthropic Claude** for AI positioning, titles, and outlines (mockable via `AI_PROVIDER=mock`)
- **Zod** validation, **React Hook Form**
- **Vitest** (unit) + **Playwright** (e2e)
- **ESLint** + **Prettier**
- **Vercel** deployment, **GitHub** source control

See `docs/architecture.md` for the full picture.

## Local setup

```bash
# 1. Install dependencies (Node 20+)
npm install

# 2. Configure environment
cp .env.example .env.local   # then fill in Clerk + Neon (+ Anthropic) values
                             # see docs/environment-variables.md
                             # tip: AI_PROVIDER=mock needs no Anthropic key

# 3. Apply database migrations
npm run db:migrate

# 4. Start the dev server
npm run dev                  # http://localhost:3000
```

## Commands

| Command                           | Purpose                               |
| --------------------------------- | ------------------------------------- |
| `npm run dev`                     | Start the development server          |
| `npm run build`                   | Production build                      |
| `npm run start`                   | Serve the production build            |
| `npm run lint`                    | ESLint                                |
| `npm run typecheck`               | TypeScript strict check               |
| `npm run format` / `format:check` | Prettier                              |
| `npm run test`                    | Vitest unit + integration tests       |
| `npm run test:e2e`                | Playwright end-to-end tests           |
| `npm run db:generate`             | Generate migrations from `db/schema/` |
| `npm run db:migrate`              | Apply migrations to `DATABASE_URL`    |
| `npm run db:studio`               | Browse data in Drizzle Studio         |

## Documentation

| Doc                                     | Contents                                  |
| --------------------------------------- | ----------------------------------------- |
| `docs/architecture.md`                  | Stack, directory layout, key decisions    |
| `docs/database.md`                      | Schema and migration workflow             |
| `docs/progress-model.md`                | How planning and project progress differ  |
| `docs/security.md`                      | Auth, ownership, validation, logging      |
| `docs/phase-2-guided-planning.md`       | The guided planning workflow              |
| `docs/phase-3-ai-outline.md`            | AI positioning, titles, and outlines      |
| `docs/phase-4-chapter-studio.md`        | Chapter writing, editing, and versions    |
| `docs/phase-5-edit-format-export.md`    | Review, formatting, and export            |
| `docs/manuscript-assembly.md`           | The one canonical assembled document      |
| `docs/deterministic-checks.md`          | The checks that need no AI                |
| `docs/manuscript-review.md`             | AI review, batching, coverage honesty     |
| `docs/findings.md`                      | The finding lifecycle                     |
| `docs/find-replace.md`                  | Manuscript-wide replacement               |
| `docs/front-back-matter.md`             | Matter templates and the legal boundary   |
| `docs/formatting-profiles.md`           | Presets, trim sizes, and the preview      |
| `docs/exports.md`                       | The export pipeline end to end            |
| `docs/export-validation.md`             | What is checked, before and after         |
| `docs/export-storage.md`                | Where files live and who can fetch them   |
| `docs/cover-brief.md`                   | The cover brief generator                 |
| `docs/ai-architecture.md`               | Provider abstraction and generation flow  |
| `docs/ai-prompts.md`                    | Prompt design and injection defences      |
| `docs/usage-limits.md`                  | Monthly AI usage accounting               |
| `docs/environment-variables.md`         | Every env var and where it comes from     |
| `docs/deployment.md`                    | Vercel setup and per-deploy checklist     |
| `docs/testing.md`                       | Unit, integration, and e2e testing        |
| `docs/phase-1-repository-audit.md`      | State of the repo before Phase 1          |
| `docs/phase-7-launch-planning.md`       | Launch planning and marketing workspace   |
| `docs/launch-architecture.md`           | Launch tables, services, one-profile rule |
| `docs/launch-readiness.md`              | The launch weights and the path to 100%   |
| `docs/launch-timelines.md`              | Versioned templates, time zones, regen    |
| `docs/honest-review-requests.md`        | The honest-review standard and checks     |
| `docs/phase-8-commerce-entitlements.md` | Commerce, entitlements, launch operations |
| `docs/commerce-architecture.md`         | Provider-neutral commerce design          |
| `docs/whop-integration.md`              | Whop SDK, identifiers, client factory     |
| `docs/whop-sandbox.md`                  | Sandbox-first setup and verification      |
| `docs/whop-webhooks.md`                 | Verified, idempotent event ingestion      |
| `docs/product-mapping.md`               | Provider-id-only product recognition      |
| `docs/customer-matching.md`             | Verified-email identity matching          |
| `docs/purchase-claiming.md`             | The race-safe self-serve claim flow       |
| `docs/entitlements.md`                  | Keys, gating, and the migration policy    |
| `docs/founder-access.md`                | What grants and revokes Founder access    |
| `docs/ai-allowance-commerce.md`         | Entitlement-derived AI allowance          |
| `docs/refunds-and-disputes.md`          | Refund and dispute policy in code         |
| `docs/reconciliation.md`                | Drift detection and repeatable repair     |
| `docs/admin-commerce.md`                | Admin dashboard, actions, audit trail     |
| `docs/commerce-security.md`             | The commerce security review              |
| `docs/privacy-data-minimization.md`     | What buyer data is (never) stored         |
| `docs/first-paid-customer.md`           | The gate before the product goes public   |
| `docs/production-go-live.md`            | The full launch operations checklist      |
| `docs/backup-and-recovery.md`           | Neon backup posture and restore runbook   |

## Deployment overview

The app deploys to Vercel (framework preset: Next.js). Set the env vars from
`.env.example` in the Vercel project, apply migrations to the target Neon
database, and every push gets a preview deployment. Full steps:
`docs/deployment.md`.

## Branching strategy

- `main` — production; never pushed to directly
- `develop` — integration branch; feature PRs target this
- `feature/*` — one branch per unit of work (e.g. `feature/phase-1-foundation`)
