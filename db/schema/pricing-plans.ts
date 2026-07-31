import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { publishingFormatEnum } from "./publishing-profiles";
import { projects } from "./projects";
import { users } from "./users";

export const pricingPlanStatusEnum = pgEnum("pricing_plan_status", [
  "draft",
  "reviewed",
  "selected",
  "outdated",
]);

/**
 * One pricing scenario — an **estimate**, and structured so it cannot
 * quietly become anything more.
 *
 * Every number the calculation used is stored beside the result:
 * `assumptions` carries the rates and costs as entered or seeded,
 * `calculation_version` names the formula, and the reference bounds are
 * labelled references. When the underlying assumptions change, the plan
 * is marked `outdated` rather than silently recalculated — an author who
 * reviewed a number should not find it changed under them.
 *
 * Nothing here is a royalty promise. Actual KDP figures are computed by
 * Amazon at publish time, and the UI says so wherever a number appears.
 */
export const pricingPlans = pgTable(
  "pricing_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    format: publishingFormatEnum("format").notNull().default("ebook"),
    marketplace: text("marketplace").notNull().default("amazon.com"),
    currency: text("currency").notNull().default("USD"),
    /** A scenario label: "Launch price", "Standard price". */
    planName: text("plan_name").notNull().default("Standard price"),
    listPrice: real("list_price"),
    estimatedDeliveryCost: real("estimated_delivery_cost"),
    estimatedPrintCost: real("estimated_print_cost"),
    /** 0-1, e.g. 0.7. From assumptions the author confirmed, not gospel. */
    estimatedRoyaltyRate: real("estimated_royalty_rate"),
    estimatedRoyaltyAmount: real("estimated_royalty_amount"),
    minimumPriceReference: real("minimum_price_reference"),
    maximumPriceReference: real("maximum_price_reference"),
    calculationVersion: text("calculation_version").notNull().default("pricing-v1"),
    /** The inputs the estimate used, verbatim, so it can be audited. */
    assumptions: jsonb("assumptions").$type<Record<string, string | number>>(),
    status: pricingPlanStatusEnum("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("pricing_plans_project_idx").on(table.projectId),
    index("pricing_plans_user_idx").on(table.userId),
  ],
);

export type PricingPlan = typeof pricingPlans.$inferSelect;
export type NewPricingPlan = typeof pricingPlans.$inferInsert;
