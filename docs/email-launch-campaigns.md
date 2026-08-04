# Email Launch Campaigns

Campaigns (`email_campaigns`) and versioned messages (`email_messages`)
under the launch profile. The default seven-email sequence seeds from
`lib/launch/email-templates.ts` (see docs/email-launch-swipe-file.md):
problem → author story → what the reader learns → reveal → launch →
questions → honest follow-up.

**Versioning**: every save (manual or AI) creates a new version; the
previous current version becomes `superseded`; exactly one version per
(campaign, message_key) is current; history is listed read-only. New
versions always start as `draft` — approval (`approved`) is a separate
explicit author action, per message. `scheduled_externally` /
`sent_externally` record what the author did in their own email tool.

**Sanitization**: `body_html` passes the shared allow-list sanitizer on
every write path; `body_plain_text` derives from the sanitized HTML.
Copy buttons expose both. AI drafts (`created_by: "ai"`, with
`generation_id`) are labeled and cannot be approved by anything but the
author.

**Honesty**: no invented sales, testimonials, awards, urgency,
discounts, or deadlines; missing facts appear as `[AUTHOR: …]`
placeholders. Subject-line guidance is deterministic
(docs/subject-line-guidance.md).

**No sending**: no provider integration, no credentials, no scheduling
execution. Sender name and reply-to are display labels for planning.
