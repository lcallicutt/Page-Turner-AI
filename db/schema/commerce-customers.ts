import {
  index,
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
 * Where the customer↔account mapping stands. "matched" is the only state
 * that lets purchases flow into entitlements automatically; everything
 * ambiguous parks in needs_review/conflict for a human instead of guessing.
 */
export const commerceMatchStatusEnum = pgEnum("commerce_match_status", [
  "unmatched",
  "matched",
  "needs_review",
  "conflict",
  "detached",
]);

/** How a match was established — kept for audit and for undoing bad matches. */
export const commerceMatchMethodEnum = pgEnum("commerce_match_method", [
  "verified_email",
  "manual_claim",
  "admin",
  "existing_mapping",
]);

/**
 * One buyer identity at one provider. Deliberately minimal: a normalized
 * email and an optional display name are all the personal data identity
 * matching needs — no addresses, no payment instruments, no tax data
 * (docs/privacy-data-minimization.md). `clerk_user_id` is the local link;
 * matching it is governed by the identity service's verified-email rules,
 * never by resemblance.
 */
export const commerceCustomers = pgTable(
  "commerce_customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: commerceProviderEnum("provider").notNull(),
    /** The provider's customer/user id (Whop: `user_…`). */
    providerCustomerId: text("provider_customer_id").notNull(),
    /** Lowercased, trimmed purchase email. Nullable — providers may withhold it. */
    emailNormalized: text("email_normalized"),
    displayName: text("display_name"),
    clerkUserId: text("clerk_user_id"),
    matchStatus: commerceMatchStatusEnum("match_status").notNull().default("unmatched"),
    matchedAt: timestamp("matched_at", { withTimezone: true }),
    matchMethod: commerceMatchMethodEnum("match_method"),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commerce_customers_provider_customer_unique").on(
      table.provider,
      table.providerCustomerId,
    ),
    index("commerce_customers_email_idx").on(table.emailNormalized),
    index("commerce_customers_clerk_idx").on(table.clerkUserId),
    index("commerce_customers_status_idx").on(table.matchStatus),
  ],
);

export type CommerceCustomerRow = typeof commerceCustomers.$inferSelect;
export type NewCommerceCustomerRow = typeof commerceCustomers.$inferInsert;
