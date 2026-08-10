# Admin Commerce

Operational tooling under `/dashboard/admin/commerce` (overview,
products, customers, purchases, entitlements, events, reconciliation).

## Admin authorization

The smallest safe server-side mechanism (`lib/commerce/admin.ts`):
**`ADMIN_CLERK_USER_IDS`** — a comma-separated list of Clerk user ids,
read server-side only. No hardcoded emails, no client flags, no query
parameters, no localStorage; changing admins is a deployment
configuration change, appropriate friction for a solo-operator
business. Empty configuration = no admins exist.

- `requireAdminPage()` — every admin layout AND page (defense in
  depth); non-admins are redirected to `/dashboard`, signed-out
  visitors to sign-in.
- `requireAdminAction()` — every admin server action; non-admins get a
  typed forbidden error (tested).

## Dashboard contents

Overview stat cards (Founder purchases, matched/unmatched customers,
active/revoked entitlements, refunds, disputes, failed events, last
reconciliation) plus an "attention needed" list (failed events,
needs-review customers, partial refunds). Detail pages have
status filters. **Payload JSON and metadata columns are never
rendered**; no secrets exist in these tables to begin with, and the
UI only shows the listed metadata columns.

## Admin actions

Every action requires a stated **reason** (min length enforced),
happens through a confirm step in the UI, and writes a
`commerce_audit_events` row:

| Action                                            | Notes                                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| Grant entitlement                                 | source_type `admin`                                                               |
| Revoke / suspend entitlement                      | `revoked` vs reversible `inactive`                                                |
| Restore entitlement                               | re-grant with `restore:` reason                                                   |
| Attach purchase → user                            | same guarded NULL→id update as self-claims — cannot steal a just-claimed purchase |
| Detach purchase                                   | for fixing bad mappings; detach-then-attach to re-map                             |
| Mark customer needs_review / unmatched / detached | clears the link outside needs_review                                              |
| Retry failed event                                | replays the stored redacted payload through the processors                        |
| Run reconciliation                                | `docs/reconciliation.md`                                                          |
| Sync product mapping                              | refreshes display snapshot from the provider                                      |

Commerce history is never silently edited: statuses move through the
same audited services the webhook path uses, purchases and events are
never deleted, and the audit trail is append-only.
