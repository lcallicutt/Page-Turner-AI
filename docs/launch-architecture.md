# Launch Architecture

## One primary launch profile per project

`launch_profiles` is unique on `project_id`. The original book launch is
the primary campaign; multiple email and social campaigns hang off that
one profile, and evergreen campaigns continue after `launch_completed`.
A re-launch reuses the profile with new campaigns — concurrent separate
launch profiles per project are deliberately unsupported, keeping
readiness, progress, and history single-sourced. (Revisit only if a
real multi-launch product need appears.)

## Tables (migration 0011)

| Table                                   | Purpose                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `launch_profiles`                       | Strategy, dates, time zone, links, budget, lifecycle stamps                                                        |
| `launch_tasks`                          | Timeline + checklist rows; template/user/ai/system sourced; channel-gated; `outdated_template` instead of deletion |
| `launch_milestones`                     | Named moments with target/actual dates                                                                             |
| `launch_assets`                         | Tracking records; URL or status suffices; `storage_reference` opaque                                               |
| `email_campaigns` / `email_messages`    | Campaigns and versioned messages (`is_current`, `version_number`, `created_by`, `generation_id`)                   |
| `social_campaigns` / `social_posts`     | Same versioning per (post_key, platform)                                                                           |
| `launch_contacts` / `outreach_messages` | Author-entered contacts with consent basis; versioned drafts                                                       |
| `review_request_workflows`              | Honest-review workflow with `honesty_acknowledged`                                                                 |
| `launch_metrics`                        | Manual entries only (`source` defaults `manual`)                                                                   |
| `launch_retrospectives`                 | The author's review                                                                                                |
| `launch_events`                         | Append-only history                                                                                                |

Shared enums reused from Phase 6: `checklist_status`, `required_level`.
New enums: launch type/status/goal, task source, milestone status,
asset status, campaign status, content status, created-by, outreach
status, review workflow status, launch event type. Open vocabularies
(asset types, platforms, metric types, campaign types) are bounded
validated slugs, not enums, so authors can add custom kinds without a
migration.

## Services

- `lib/launch/timeline-templates.ts` — versioned templates + stage
  offsets + deterministic `dueDateFor`.
- `lib/launch/launch-service.ts` — profile lifecycle, additive
  idempotent timeline (re)generation, `deriveLaunchState` (the single
  derivation every page, dashboard, and the progress sync read),
  `recordLaunchEvent`, `taskIsApplicable`.
- `lib/launch/readiness.ts` — weights, completion over applicable
  weights, `isReadyToLaunch`, `nextLaunchAction`.
- `lib/launch/content-checks.ts` — deterministic review-request and
  subject-line safeguards.
- `lib/launch/email-templates.ts` / `social-templates.ts` — Resource #5
  and #6 content as versioned data.
- `lib/launch/page-guard.ts` — auth + ownership guard; foreign records
  404 identically to missing ones.

`deriveLaunchState` composes with `derivePublishingState` (reusing an
already-derived value when the caller has one) and counts blocking
manuscript findings on every call path — including before a publishing
profile exists.

## Commerce readiness (future Phase 8)

Launch profiles store public `primary_sales_url` / `backup_sales_url`
(https-only, never fetched). No payment provider objects, credentials,
webhooks, or entitlements exist in Phase 7. A future "Commerce,
Entitlements, and Launch Operations" phase can add Whop (or another
provider) checkout, verified webhooks, purchase/membership records, and
an entitlement service without changing the launch schema.
