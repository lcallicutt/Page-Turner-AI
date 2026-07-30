# PageTurner AI — Full Product & Build Prompt

This document is the master specification for **PageTurner AI**, an AI-assisted
ebook creation SaaS. It combines the technical architecture, the core
application feature set, and the Resource Vault into a single build prompt
that can be handed to an engineering team or an AI coding agent to scaffold
the product end to end.

---

## 1. SaaS Architecture

PageTurner AI is a multi-tenant SaaS built on the following stack:

| Layer          | Choice                                | Notes                                                                                                                                                                                                                      |
| -------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework      | **Next.js (App Router) + TypeScript** | Server components for data-heavy pages, client components for editors/wizards, Route Handlers + Server Actions for mutations.                                                                                              |
| UI             | **Tailwind CSS + shadcn/ui**          | shadcn/ui provides the base component library (forms, dialogs, cards, progress bars); Tailwind handles layout/theming.                                                                                                     |
| Database       | **Neon PostgreSQL**                   | Serverless Postgres, branch-per-preview-deploy. Access via Prisma or Drizzle ORM using Neon's serverless (HTTP/WebSocket) driver so it works in edge/serverless functions.                                                 |
| Auth           | **Clerk**                             | Handles sign-up/sign-in, session management, and user profile UI. Clerk `userId` is the foreign key for all app data. Route middleware protects everything under `/dashboard`.                                             |
| AI             | **Anthropic API (Claude)**            | Powers title/subtitle generation, outline generation, chapter drafting/regeneration, and the AI tools inside the Resource Vault. Called from Server Actions/Route Handlers, streamed to the client.                        |
| Payments       | **Stripe**                            | Subscription billing (Free / Pro / Lifetime-style tiers), Stripe Checkout for upgrades, Stripe Customer Portal for self-service billing, webhooks to sync entitlements into the DB.                                        |
| Hosting        | **Vercel**                            | Preview deployments per PR (each with its own Neon DB branch), production deploys from `main`, Vercel Cron for scheduled jobs (autosave cleanup, stale-version pruning).                                                   |
| Source control | **GitHub**                            | Trunk-based flow with feature branches, PR review, CI (typecheck/lint/test) before merge.                                                                                                                                  |
| Export         | **DOCX + PDF**                        | DOCX via the `docx` npm package; PDF via `@react-pdf/renderer` (or headless Chromium/Puppeteer for higher-fidelity print layouts). Both run in a serverless function that assembles front matter + chapters + back matter. |

### Cross-cutting concerns

- **Entitlements**: a single `subscriptions` table (synced via Stripe webhooks) is the source of truth for plan tier, project limits, and Resource Vault access — checked server-side on every gated route, not just in the UI.
- **Rate limiting**: per-plan limits on AI generations (e.g., Free = N chapter generations/month) enforced in the Server Action before calling Anthropic.
- **Observability**: log every AI call (`ai_generation_logs`) with tokens used, latency, and outcome for cost tracking and debugging.

---

## 2. Core PageTurner AI Application

### 2.1 User Dashboard (`/dashboard`)

Landing page after login. Shows all ebook projects as cards (title, cover placeholder, progress %, last edited), a "New Project" CTA, plan/usage summary, and a link into the Resource Vault.

### 2.2 Ebook Project Creation (`/dashboard/projects/new`)

A guided wizard that creates a `projects` row and walks the user through steps 2.3–2.6 below, saving progress at each step so the user can leave and resume.

### 2.3 Book Vision & Reader Avatar

A structured worksheet (topic, transformation promised, tone, reader pain points, reader avatar: demographics, goals, objections). Stored as structured JSON on the project (`vision`, `reader_avatar`) and passed as context into every downstream AI prompt (outline, chapters, titles) so generated content stays on-voice and on-audience.

### 2.4 Book Positioning

Captures the differentiation/positioning statement (what makes this book different, competing alternatives, unique mechanism). Feeds the same prompt-context object as vision/avatar.

### 2.5 AI-Generated Titles & Subtitles

Server Action calls Claude with vision + positioning to return multiple title/subtitle options. User can regenerate, tweak the generation instructions, and select a title — selection is stored with the rejected options kept in `version history` for reference.

### 2.6 Outline Creation

AI generates a chapter-by-chapter outline (chapter titles + one-line summaries) from vision/positioning/title. Rendered as a drag-and-drop reorderable list (shadcn/ui + dnd) that's fully user-editable before chapter generation begins. Stored in an `outline_items` table ordered by `position`.

### 2.7 Chapter Generation

For each outline item, a Server Action streams a Claude-generated chapter draft into a `chapters` row, using vision/positioning/outline as shared context plus the neighboring chapters' summaries for continuity.

### 2.8 Chapter Editing & Regeneration

A rich text editor (e.g., Tiptap) per chapter with:

- Full-chapter "Regenerate" (optionally with extra instructions, e.g., "make this more conversational").
- Selective regeneration of a highlighted passage only.
- Manual editing that autosaves (see 2.10).

### 2.9 Version History

Every autosave and every AI generation/regeneration writes an immutable snapshot to `chapter_versions` (content, source: `manual` | `ai_generate` | `ai_regenerate`, timestamp). UI exposes a version timeline with diff view and one-click restore.

### 2.10 Autosaving

Editor changes are debounced (~2s idle) and saved via a Server Action; a save indicator ("Saving… / Saved") reflects state. Autosave writes only create a new `chapter_versions` row when content actually changed (hash comparison) to avoid noise.

### 2.11 Project Progress Tracking

Computed from: vision complete, positioning complete, title selected, outline complete, chapters written / total chapters. Shown as a progress bar on the dashboard card and a checklist on the project overview page.

### 2.12 DOCX and PDF Export

`/dashboard/projects/:id/export` compiles title page, table of contents (from the outline), and all chapters in order into a DOCX and/or PDF, generated server-side and returned as a download.

### 2.13 Account & Billing Settings

`/dashboard/settings` combines Clerk's `<UserProfile />` for account details with a billing panel: current plan, usage against limits, "Manage billing" button that opens the Stripe Customer Portal, and upgrade CTAs for Free-tier users.

---

## 3. Resource Vault

The Resource Vault (`/dashboard/vault`) is a protected, entitlement-gated
section of the dashboard — not a folder of downloadable files. It contains
six resources, each with its own dedicated page and, where it adds real
value, an interactive AI-powered tool rather than a static PDF.

**Data model:**

- `resources` — id, slug, title, description, estimated_value, category, related_ai_tool, instructions, preview_asset_url, download_asset_url.
- `user_resource_progress` — user_id, resource_id, status (`not_started` | `in_progress` | `complete`), completed_at.
- `generated_swipe_emails` (and similar tables per interactive tool) — user_id, project_id, template_key, filled_fields (JSON), ai_generated_copy, created_at.

**Every resource page (`/dashboard/vault/:slug`) includes:**

1. Description and estimated value ("$X value" badge, rolling up into the bundle's total perceived value).
2. Preview (embedded PDF viewer or image carousel — no full download required to preview).
3. Download button (signed URL from blob storage, e.g., Vercel Blob).
4. Completion status with a **Mark complete** toggle, reflected on the dashboard progress view.
5. Related AI tool — a deep link into whichever PageTurner AI feature complements the resource (e.g., the Outline step for the Planning Workbook).
6. Usage instructions — short "how to use this" guide specific to that resource.

### The six resources

1. **Ebook Planning Workbook** — interactive worksheet mirroring the app's Vision/Positioning/Outline steps; can be filled in directly and optionally synced into a new project.
2. **Canva Book Cover Pack** — preview gallery of cover templates with an "Open in Canva" button (Canva template link) so the user edits their chosen cover directly in Canva.
3. **Ebook Launch Checklist** — a persisted, per-user checklist (checkbox state saved to `user_resource_progress` sub-items) with progress %, not just a printable PDF.
4. **KDP Publishing Checklist** — same interactive checklist pattern as the Launch Checklist, scoped to Amazon KDP submission steps.
5. **Email Launch Swipe File** — the flagship interactive resource (detailed below).
6. **Social Media Launch Pack** — a library of post templates (by platform/launch phase) that can each be personalized with AI and copied, using the same pattern as the Swipe File.

### Email Launch Swipe File — interactive flow (reference implementation for "more than a PDF")

`/dashboard/vault/email-launch-swipe-file` lists every email template (e.g.,
pre-launch announcement, launch day, cart-close/urgency, thank-you/review
request). Selecting one opens a template detail view where the user can:

1. **Open** the template to see the base copy with `{{placeholders}}` (book title, author, hook, CTA link, bonus offer).
2. **Fill in their book details** — either typed manually or pulled automatically from an existing project (title, positioning, reader avatar) via a project picker.
3. **Generate a personalized version with AI** — a Server Action sends the template + filled fields + project context to Claude and returns a fully personalized draft, streamed into an editable text area.
4. **Copy** the generated email to clipboard with one click.
5. **Save** the generated version to `generated_swipe_emails`, linked to the project, so it reappears in "My Generated Emails" for that resource on return visits, and counts toward the resource's completion status.

This same fill → generate → copy → save pattern applies to the Social Media
Launch Pack and can extend to the checklists (checkbox persistence) and the
Planning Workbook (sync-to-project), which is what makes the bundle feel
substantially more valuable than a static $47 download.

---

## 4. Suggested Schema Overview

```
users                 (clerk_id PK, email, created_at)
subscriptions         (user_id FK, stripe_customer_id, stripe_subscription_id, plan, status)
projects              (id, user_id FK, title, vision JSON, reader_avatar JSON, positioning JSON, status, created_at, updated_at)
titles                (id, project_id FK, text, subtitle, selected BOOLEAN, source)
outline_items         (id, project_id FK, position, title, summary)
chapters              (id, project_id FK, outline_item_id FK, content, status)
chapter_versions      (id, chapter_id FK, content, source, created_at)
resources             (id, slug, title, description, estimated_value, related_ai_tool, instructions, preview_asset_url, download_asset_url)
user_resource_progress(user_id FK, resource_id FK, status, completed_at)
generated_swipe_emails(id, user_id FK, project_id FK, template_key, filled_fields JSON, ai_generated_copy, created_at)
ai_generation_logs    (id, user_id FK, feature, tokens_used, latency_ms, created_at)
```

---

## 5. Proposed Route Structure (Next.js App Router)

```
/                                  marketing/landing page
/sign-in, /sign-up                 Clerk auth
/dashboard                         projects overview
/dashboard/projects/new            project creation wizard
/dashboard/projects/[id]           project overview + progress
/dashboard/projects/[id]/vision
/dashboard/projects/[id]/positioning
/dashboard/projects/[id]/titles
/dashboard/projects/[id]/outline
/dashboard/projects/[id]/chapters/[chapterId]
/dashboard/projects/[id]/export
/dashboard/vault                   Resource Vault index
/dashboard/vault/[slug]            individual resource page
/dashboard/settings                account + billing
/api/webhooks/stripe               Stripe webhook handler
/api/webhooks/clerk                Clerk webhook handler (user sync)
```

---

## 6. Monetization Tie-In

- **Free tier**: limited projects/generations, no Resource Vault access.
- **Pro tier**: unlimited projects, full generation limits, full Resource Vault access — positioned so the Vault alone (six resources at their stated estimated values) exceeds the standalone $47 bundle price, justifying the subscription.
- Stripe Checkout handles upgrade; Stripe Customer Portal handles plan changes/cancellation; webhooks keep `subscriptions` (and therefore Vault/generation entitlements) in sync in real time.
