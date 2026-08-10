import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { commerceProducts, type CommerceProductRow } from "@/db/schema";
import { getCommerceEnv } from "@/lib/env";
import { recordCommerceAudit } from "./audit";
import { CommerceError } from "./errors";
import { getCommerceProvider } from "./provider-registry";
import { FOUNDER_ACCESS, FOUNDER_BUNDLE_KEY } from "./types";

/**
 * Product mapping initialization and sync.
 *
 * The Founder Bundle mapping is created from WHOP_FOUNDER_PRODUCT_ID —
 * the Whop PRODUCT id (`prod_…`), optionally pinned to a plan
 * (WHOP_FOUNDER_PLAN_ID, `plan_…`). Identification is by these provider
 * ids and nothing else: display name, price, and URL slug are explicitly
 * not identity (docs/product-mapping.md). Price/name snapshots are
 * display data refreshed by sync, never used for recognition.
 */

export async function seedFounderProductMapping(): Promise<CommerceProductRow> {
  const env = getCommerceEnv();
  if (!env.WHOP_FOUNDER_PRODUCT_ID) {
    throw new CommerceError(
      "not-configured",
      "WHOP_FOUNDER_PRODUCT_ID is not set; the Founder mapping cannot be created",
    );
  }

  const db = getDb();
  const [row] = await db
    .insert(commerceProducts)
    .values({
      provider: "whop",
      providerProductId: env.WHOP_FOUNDER_PRODUCT_ID,
      providerPlanId: env.WHOP_FOUNDER_PLAN_ID ?? null,
      internalKey: FOUNDER_BUNDLE_KEY,
      name: "PageTurner AI Founder Bundle",
      description:
        "Plan, write, publish, and launch your ebook with confidence. One-time Founder purchase.",
      productType: "software_access",
      billingType: "one_time",
      currency: "usd",
      // Display snapshot of the current Founder price; recognition never
      // reads this and sync refreshes it from the provider.
      amountMinor: 4700,
      isActive: 1,
      grantsEntitlementKey: FOUNDER_ACCESS,
    })
    .onConflictDoUpdate({
      target: commerceProducts.internalKey,
      set: {
        providerProductId: env.WHOP_FOUNDER_PRODUCT_ID,
        providerPlanId: env.WHOP_FOUNDER_PLAN_ID ?? null,
        grantsEntitlementKey: FOUNDER_ACCESS,
        isActive: 1,
        updatedAt: new Date(),
      },
    })
    .returning();

  return row;
}

/** Refresh a mapping's display snapshot (name, price) from the provider. */
export async function syncProductMapping(
  internalKey: string,
  actorClerkUserId: string,
): Promise<CommerceProductRow> {
  const db = getDb();
  const [mapping] = await db
    .select()
    .from(commerceProducts)
    .where(eq(commerceProducts.internalKey, internalKey))
    .limit(1);
  if (!mapping) {
    throw new CommerceError("not-found", "Product mapping not found");
  }

  const provider = getCommerceProvider();
  const remote = await provider.fetchProduct(mapping.providerProductId);
  if (!remote) {
    throw new CommerceError("not-found", "Product no longer exists at the provider");
  }

  const [updated] = await db
    .update(commerceProducts)
    .set({
      name: remote.name,
      description: remote.description ?? mapping.description,
      currency: remote.currency,
      amountMinor: remote.amountMinor > 0 ? remote.amountMinor : mapping.amountMinor,
      lastSyncedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(commerceProducts.id, mapping.id))
    .returning();

  await recordCommerceAudit({
    actorType: "admin",
    actorId: actorClerkUserId,
    action: "product.synced",
    targetType: "product",
    targetId: mapping.id,
    safeSummary: `Product mapping ${internalKey} synced from provider ${mapping.providerProductId}`,
  });

  return updated;
}

/** All mappings, for the admin products page. */
export async function listProductMappings(): Promise<CommerceProductRow[]> {
  const db = getDb();
  return db.select().from(commerceProducts);
}
