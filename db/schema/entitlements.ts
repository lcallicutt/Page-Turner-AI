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
import { commerceProviderEnum } from "./commerce-products";

/**
 * Entitlement lifecycle. "pending" exists for grants that are known but not
 * yet effective (e.g. a matched purchase awaiting review); "inactive" is a
 * reversible suspension (dispute under review), distinct from "revoked"
 * (a decision) and "expired" (time ran out on a time-bounded grant).
 */
export const entitlementStatusEnum = pgEnum("entitlement_status", [
  "active",
  "inactive",
  "revoked",
  "expired",
  "pending",
]);

/** What kind of thing granted an entitlement. Provider-neutral by design. */
export const entitlementSourceTypeEnum = pgEnum("entitlement_source_type", [
  "purchase",
  "membership",
  "admin",
  "promotion",
  "legacy",
  "manual",
]);

/**
 * The canonical answer to "what is this authenticated user entitled to?".
 *
 * Keyed by Clerk user id (the identity that survives everything else) and
 * an entitlement key from the catalog below. Deliberately provider-neutral:
 * a row knows it came from a purchase/membership/admin/promotion and which
 * source row, but holds no Whop-specific logic — page loads read THIS
 * table, never a commerce provider. The initial key is "founder_access".
 *
 * One row per (user, key): grants and revocations mutate the row's status
 * with an audit trail beside it (commerce_audit_events), so "has access"
 * is a single indexed lookup.
 */
export const entitlements = pgTable(
  "entitlements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clerkUserId: text("clerk_user_id").notNull(),
    entitlementKey: text("entitlement_key").notNull(),
    sourceType: entitlementSourceTypeEnum("source_type").notNull(),
    /** Local id of the granting record (purchase/membership row id). */
    sourceId: uuid("source_id"),
    sourceProvider: commerceProviderEnum("source_provider"),
    status: entitlementStatusEnum("status").notNull().default("pending"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revocationReason: text("revocation_reason"),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("entitlements_user_key_unique").on(table.clerkUserId, table.entitlementKey),
    index("entitlements_user_idx").on(table.clerkUserId),
    index("entitlements_key_idx").on(table.entitlementKey),
    index("entitlements_status_idx").on(table.status),
    index("entitlements_source_idx").on(table.sourceType, table.sourceId),
  ],
);

/**
 * Data-driven catalog of what each entitlement key means: display name,
 * feature flags, and the AI allowance it carries. `default_ai_allowance`
 * of 0 means "no allowance from this entitlement" — the usage system's
 * environment default still applies. There is deliberately no "unlimited"
 * representation. Only "founder_access" ships active; future keys
 * (creator_access, pro_access, ai_credit_pack) arrive as rows, not code.
 */
export const entitlementDefinitions = pgTable(
  "entitlement_definitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entitlementKey: text("entitlement_key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    featureFlags: jsonb("feature_flags").$type<Record<string, boolean>>(),
    /** Monthly AI generations this entitlement grants. 0 = none from here. */
    defaultAiAllowance: integer("default_ai_allowance").notNull().default(0),
    isActive: integer("is_active").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("entitlement_definitions_key_unique").on(table.entitlementKey)],
);

export type EntitlementRow = typeof entitlements.$inferSelect;
export type NewEntitlementRow = typeof entitlements.$inferInsert;
export type EntitlementDefinitionRow = typeof entitlementDefinitions.$inferSelect;
export type NewEntitlementDefinitionRow = typeof entitlementDefinitions.$inferInsert;
export type EntitlementStatus = (typeof entitlementStatusEnum.enumValues)[number];
export type EntitlementSourceType = (typeof entitlementSourceTypeEnum.enumValues)[number];
