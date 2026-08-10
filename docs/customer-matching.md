# Customer Matching

How a Whop buyer becomes a PageTurner AI user —
`lib/commerce/identity-service.ts`. A wrong grant is worse than a
pending one, so every rule errs toward "wait for a human".

## Automatic matching (webhook / reconciliation time)

For a commerce customer with a normalized purchase email:

```
Whop buyer email
  → lowercased, trimmed
  → Clerk backend lookup (all accounts holding that address)
  → EXACTLY ONE account, and that account has VERIFIED the address
      → attach commerce customer (match_method: verified_email)
      → purchases link to the user; a succeeded mapped purchase grants
```

Everything else refuses to guess:

| Situation                                     | Result                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| No Clerk account has the email                | stays `unmatched` — claimable later                                          |
| One account, address **unverified** there     | stays `unmatched` — never auto-match on an unverified address                |
| Two or more candidate accounts                | `needs_review` — admin resolves                                              |
| Customer already linked to a _different_ user | `conflict` — never silently re-linked                                        |
| Clerk unreachable                             | stays `unmatched`; webhook processing still succeeds; reconciliation retries |

Accounts are never merged automatically. Match method and timestamp are
recorded; admin actions can detach a bad mapping (audited, with
reason).

## Match states

`unmatched` → `matched` (via `verified_email`, `manual_claim`, `admin`,
or `existing_mapping`) | `needs_review` | `conflict` | `detached`.

## Data minimization

Matching needs exactly: the provider customer id, the normalized
purchase email, and an optional display name. Nothing else about the
buyer is stored (`docs/privacy-data-minimization.md`).

## Manual paths

- Self-serve claim: `docs/purchase-claiming.md`.
- Admin attach/detach with reason + audit: `docs/admin-commerce.md`.
