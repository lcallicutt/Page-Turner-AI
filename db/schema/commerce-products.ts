import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Which external commerce system a record came from. "whop" is the only
 * provider implemented in Phase 8; the rest are reserved so provider-neutral
 * records (manual grants, promotions, admin actions, a future Stripe
 * integration) never need a schema change.
 */
export const commerceProviderEnum = pgEnum("commerce_provider", [
  "whop",
  "stripe",
  "manual",
  "promotion",
  "admin",
]);

/** What kind of thing a commerce product sells. */
export const commerceProductTypeEnum = pgEnum("commerce_product_type", [
  "software_access",
  "subscription",
  "ai_credit_pack",
  "manual",
]);

/** How a commerce product bills. The Founder Bundle is one_time. */
export const commerceBillingTypeEnum = pgEnum("commerce_billing_type", [
  "one_time",
  "recurring",
  "usage",
  "free",
  "manual",
]);

/**
 * The catalog of sellable things this application recognizes, keyed both by
 * a stable internal key ("founder_bundle") and by the provider's identifier
 * (a Whop product id, `prod_…`). Product recognition happens ONLY by
 * (provider, provider_product_id) — never by display name, price, or URL
 * slug — so a renamed or repriced Whop product still maps correctly, and an
 * unknown product can never grant access by resembling a known one.
 *
 * Prices here are a synced snapshot for display and reconciliation. The
 * charged amount always comes from the verified provider payload; nothing
 * trusts a client-supplied price.
 */
export const commerceProducts = pgTable(
  "commerce_products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: commerceProviderEnum("provider").notNull(),
    /** The provider's sellable-object id (Whop: product id, `prod_…`). */
    providerProductId: text("provider_product_id").notNull(),
    /** The provider's pricing-object id when distinct (Whop: plan id, `plan_…`). */
    providerPlanId: text("provider_plan_id"),
    /** Stable application-internal key, e.g. "founder_bundle". */
    internalKey: text("internal_key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    productType: commerceProductTypeEnum("product_type").notNull(),
    billingType: commerceBillingTypeEnum("billing_type").notNull(),
    /** Lowercase ISO currency code, e.g. "usd". */
    currency: text("currency").notNull().default("usd"),
    /** Price snapshot in minor units (cents). Display only — never authoritative. */
    amountMinor: integer("amount_minor").notNull().default(0),
    isActive: integer("is_active").notNull().default(1),
    /** Which entitlement a recognized purchase of this product grants. */
    grantsEntitlementKey: text("grants_entitlement_key"),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean>>(),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commerce_products_provider_product_unique").on(
      table.provider,
      table.providerProductId,
    ),
    uniqueIndex("commerce_products_internal_key_unique").on(table.internalKey),
    index("commerce_products_entitlement_idx").on(table.grantsEntitlementKey),
  ],
);

export type CommerceProductRow = typeof commerceProducts.$inferSelect;
export type NewCommerceProductRow = typeof commerceProducts.$inferInsert;
export type CommerceProviderId = (typeof commerceProviderEnum.enumValues)[number];
