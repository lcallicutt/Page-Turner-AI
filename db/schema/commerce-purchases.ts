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
import {
  commerceBillingTypeEnum,
  commerceProducts,
  commerceProviderEnum,
} from "./commerce-products";
import { commerceCustomers } from "./commerce-customers";

/**
 * Local status of a payment, derived from verified provider events and
 * reconciliation — never from a browser. Refund/dispute transitions keep
 * the row; commerce history is append-only in spirit (status moves, but a
 * purchase is never deleted because of what happened to it later).
 */
export const commercePurchaseStatusEnum = pgEnum("commerce_purchase_status", [
  "pending",
  "succeeded",
  "failed",
  "refunded",
  "partially_refunded",
  "disputed",
  "reversed",
]);

/**
 * One payment at one provider. `(provider, provider_payment_id)` is unique,
 * which is what makes webhook ingestion and reconciliation idempotent: the
 * same Whop payment can arrive any number of times, in any order, and land
 * on the same row. The nullable link columns fill in as related records
 * become known — a payment can arrive before its customer, product mapping,
 * or local account exists.
 */
export const commercePurchases = pgTable(
  "commerce_purchases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: commerceProviderEnum("provider").notNull(),
    /** The provider's payment id (Whop: `pay_…`). */
    providerPaymentId: text("provider_payment_id").notNull(),
    providerCustomerId: text("provider_customer_id"),
    commerceCustomerId: uuid("commerce_customer_id").references(() => commerceCustomers.id, {
      onDelete: "set null",
    }),
    commerceProductId: uuid("commerce_product_id").references(() => commerceProducts.id, {
      onDelete: "set null",
    }),
    providerProductId: text("provider_product_id"),
    providerPlanId: text("provider_plan_id"),
    clerkUserId: text("clerk_user_id"),
    status: commercePurchaseStatusEnum("status").notNull().default("pending"),
    /** Amount in minor units (cents), from the verified provider payload. */
    amountMinor: integer("amount_minor").notNull().default(0),
    currency: text("currency").notNull().default("usd"),
    billingType: commerceBillingTypeEnum("billing_type").notNull().default("one_time"),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    disputedAt: timestamp("disputed_at", { withTimezone: true }),
    /** Redacted, size-bounded provider details (refund totals, affiliate ids…). */
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("commerce_purchases_provider_payment_unique").on(
      table.provider,
      table.providerPaymentId,
    ),
    index("commerce_purchases_customer_idx").on(table.commerceCustomerId),
    index("commerce_purchases_product_idx").on(table.commerceProductId),
    index("commerce_purchases_clerk_idx").on(table.clerkUserId),
    index("commerce_purchases_status_idx").on(table.status),
  ],
);

export type CommercePurchaseRow = typeof commercePurchases.$inferSelect;
export type NewCommercePurchaseRow = typeof commercePurchases.$inferInsert;
