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
import { commerceProducts, commerceProviderEnum } from "./commerce-products";
import { commerceCustomers } from "./commerce-customers";

/**
 * Local view of a provider membership's state, normalized from the
 * provider's richer status set (Whop has nine). "unknown" is a real state:
 * an unrecognized provider status parks there for reconciliation instead
 * of being coerced into something it isn't.
 */
export const commerceMembershipStatusEnum = pgEnum("commerce_membership_status", [
  "active",
  "inactive",
  "canceled",
  "past_due",
  "deactivated",
  "unknown",
]);

/**
 * Provider membership records. Whop issues membership objects even for
 * one-time products, so these rows exist for the Founder Bundle too — but
 * Founder access is granted from the successful one-time PAYMENT, and a
 * membership deactivation alone never revokes it
 * (docs/founder-access.md). For future recurring plans, membership state
 * IS the entitlement driver. Both behaviors read from this one table.
 */
export const commerceMemberships = pgTable(
  "commerce_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: commerceProviderEnum("provider").notNull(),
    /** The provider's membership id (Whop: `mem_…`). */
    providerMembershipId: text("provider_membership_id").notNull(),
    commerceCustomerId: uuid("commerce_customer_id").references(() => commerceCustomers.id, {
      onDelete: "set null",
    }),
    commerceProductId: uuid("commerce_product_id").references(() => commerceProducts.id, {
      onDelete: "set null",
    }),
    clerkUserId: text("clerk_user_id"),
    status: commerceMembershipStatusEnum("status").notNull().default("unknown"),
    /** The provider's own status string, kept verbatim for reconciliation. */
    providerStatus: text("provider_status"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    cancelAtPeriodEnd: integer("cancel_at_period_end").notNull().default(0),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commerce_memberships_provider_membership_unique").on(
      table.provider,
      table.providerMembershipId,
    ),
    index("commerce_memberships_customer_idx").on(table.commerceCustomerId),
    index("commerce_memberships_product_idx").on(table.commerceProductId),
    index("commerce_memberships_clerk_idx").on(table.clerkUserId),
    index("commerce_memberships_status_idx").on(table.status),
  ],
);

export type CommerceMembershipRow = typeof commerceMemberships.$inferSelect;
export type NewCommerceMembershipRow = typeof commerceMemberships.$inferInsert;
