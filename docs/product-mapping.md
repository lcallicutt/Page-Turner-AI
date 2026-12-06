# Product Mapping

How a Whop sellable becomes an application concept —
`lib/commerce/product-mapping.ts` over `commerce_products`.

## Identity rule

A product is recognized by **`(provider, provider_product_id)`** —
for Whop, the `prod_…` id — optionally pinned to a plan (`plan_…`).
Never by display name, never by price, never by URL slug (tested: a
payment for an unknown product with the same name and price grants
nothing). Renaming or repricing the Whop product cannot break or spoof
recognition.

## The Founder mapping

```
Whop product (WHOP_FOUNDER_PRODUCT_ID, prod_…)
  → internal_key: founder_bundle
  → grants_entitlement_key: founder_access
  → product_type: software_access, billing_type: one_time, $47 snapshot
```

Created/refreshed by `seedFounderProductMapping()` (idempotent upsert
on `internal_key`; requires the env var — production ids are never
hardcoded in source). Sandbox and production configure different
product ids via the same variable.

## Price/name snapshots

`name`, `description`, `currency`, `amount_minor`, `last_synced_at` are
display data for the admin dashboard, refreshed by the admin **Sync**
action (`syncProductMapping` → provider `fetchProduct`). Recognition
never reads them; the charged amount always comes from the verified
payment payload.

## Admin view

`/dashboard/admin/commerce/products` shows: Whop product id, internal
key, mapped entitlement, active status, last synchronized — plus the
per-row Sync action (audited).

## Inactive mappings

`is_active = 0` disables granting without deleting history:
`resolveProductMapping` returns null for inactive rows, so a
deactivated product's payments are stored but grant nothing.

## Future products

`creator_monthly` (recurring → `creator_access`) and AI credit packs
(`ai_credit_pack` → ledger entries) follow the identical shape: a new
row with a provider product id and a grants key. Nothing is created
automatically in this phase.
