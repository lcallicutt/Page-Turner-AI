import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  commerceProducts,
  commercePurchases,
  commerceReconciliationItems,
  commerceReconciliationRuns,
  entitlements,
  type CommerceProviderId,
} from "@/db/schema";
import { recordCommerceAudit } from "./audit";
import { logCommerceSafely } from "./errors";
import { getCommerceProvider } from "./provider-registry";
import { hasEntitlement, recomputeEntitlementsForUser } from "./entitlement-service";
import { resolveProductMapping, upsertCustomer, upsertPurchase } from "./commerce-service";
import { attemptAutoMatch } from "./identity-service";

/**
 * Admin-triggered reconciliation: compare recent provider payments and
 * local records, repair drift, and record every examined item. Webhooks
 * are notifications; THIS is the correctness mechanism.
 *
 * Safe to repeat by construction — every repair is the same idempotent
 * upsert/recompute the webhook path uses, so a second run over unchanged
 * state reports zero changes. Never triggered automatically per request;
 * an admin runs it (and a future scheduled job may, at the same entry
 * point).
 */
export async function runReconciliation(options: {
  provider: CommerceProviderId;
  limit?: number;
  actorClerkUserId: string;
}): Promise<{
  runId: string;
  status: string;
  checked: number;
  changed: number;
  errors: number;
}> {
  const db = getDb();
  const provider = getCommerceProvider();
  const limit = options.limit ?? 50;

  const [run] = await db
    .insert(commerceReconciliationRuns)
    .values({ provider: options.provider, status: "running" })
    .returning();

  let checked = 0;
  let changed = 0;
  let errors = 0;

  const addItem = async (item: {
    resourceType: string;
    providerResourceId: string;
    localResourceId?: string | null;
    status: string;
    action: string;
    notes?: string;
  }) => {
    await db.insert(commerceReconciliationItems).values({
      runId: run.id,
      resourceType: item.resourceType,
      providerResourceId: item.providerResourceId,
      localResourceId: item.localResourceId ?? null,
      status: item.status,
      action: item.action,
      notes: item.notes ?? null,
    });
  };

  try {
    // 1. Product mappings still resolve at the provider.
    const mappings = await db
      .select()
      .from(commerceProducts)
      .where(eq(commerceProducts.provider, options.provider));
    for (const mapping of mappings) {
      checked += 1;
      try {
        const remote = await provider.fetchProduct(mapping.providerProductId);
        if (!remote) {
          await addItem({
            resourceType: "product",
            providerResourceId: mapping.providerProductId,
            localResourceId: mapping.id,
            status: "drift_found",
            action: "flagged_for_review",
            notes: "Mapped product no longer exists at the provider",
          });
          changed += 1;
        } else {
          await db
            .update(commerceProducts)
            .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
            .where(eq(commerceProducts.id, mapping.id));
          await addItem({
            resourceType: "product",
            providerResourceId: mapping.providerProductId,
            localResourceId: mapping.id,
            status: "in_sync",
            action: "none",
          });
        }
      } catch (error) {
        errors += 1;
        logCommerceSafely("reconcile product", error);
        await addItem({
          resourceType: "product",
          providerResourceId: mapping.providerProductId,
          localResourceId: mapping.id,
          status: "error",
          action: "none",
          notes: "Provider fetch failed",
        });
      }
    }

    // 2. Recent provider payments exist locally with current status.
    let remotePayments: Awaited<ReturnType<typeof provider.listPayments>>;
    try {
      remotePayments = await provider.listPayments({ limit });
    } catch (error) {
      errors += 1;
      logCommerceSafely("reconcile listPayments", error);
      remotePayments = [];
    }

    const touchedUsers = new Set<string>();
    for (const remote of remotePayments) {
      checked += 1;
      const [local] = await db
        .select()
        .from(commercePurchases)
        .where(
          and(
            eq(commercePurchases.provider, options.provider),
            eq(commercePurchases.providerPaymentId, remote.providerPaymentId),
          ),
        )
        .limit(1);

      const customerRow = remote.customer
        ? await upsertCustomer(options.provider, remote.customer)
        : null;
      let clerkUserId: string | null = null;
      if (customerRow) {
        const match = await attemptAutoMatch(customerRow);
        clerkUserId = match.outcome === "matched" ? match.clerkUserId : null;
      }
      const product = await resolveProductMapping(options.provider, remote.providerProductId);
      const row = await upsertPurchase(options.provider, remote, {
        commerceCustomerId: customerRow?.id ?? null,
        commerceProductId: product?.id ?? null,
        clerkUserId,
      });
      if (row.clerkUserId) touchedUsers.add(row.clerkUserId);

      if (!local) {
        changed += 1;
        await addItem({
          resourceType: "purchase",
          providerResourceId: remote.providerPaymentId,
          localResourceId: row.id,
          status: "missing_local",
          action: "created",
          notes: "Purchase existed at the provider but not locally; created",
        });
      } else if (local.status !== row.status) {
        changed += 1;
        await addItem({
          resourceType: "purchase",
          providerResourceId: remote.providerPaymentId,
          localResourceId: row.id,
          status: "drift_found",
          action: "updated",
          notes: `Status ${local.status} → ${row.status}`,
        });
      } else {
        await addItem({
          resourceType: "purchase",
          providerResourceId: remote.providerPaymentId,
          localResourceId: row.id,
          status: "in_sync",
          action: "none",
        });
      }
    }

    // 3. Entitlements match what the (now current) purchases imply.
    for (const clerkUserId of touchedUsers) {
      checked += 1;
      const before = await hasEntitlement(clerkUserId, "founder_access");
      await recomputeEntitlementsForUser(clerkUserId, {
        actorType: "reconciliation",
        actorId: options.actorClerkUserId,
        reason: `reconciliation run ${run.id}`,
      });
      const after = await hasEntitlement(clerkUserId, "founder_access");
      if (before !== after) {
        changed += 1;
        await addItem({
          resourceType: "entitlement",
          providerResourceId: clerkUserId,
          status: "drift_found",
          action: "updated",
          notes: `founder_access ${before} → ${after}`,
        });
      } else {
        await addItem({
          resourceType: "entitlement",
          providerResourceId: clerkUserId,
          status: "in_sync",
          action: "none",
        });
      }
    }

    // 4. Orphans: local succeeded purchases with a claimed user but no
    //    active entitlement on a mapped product (surfaced, not auto-fixed
    //    when a revocation explains it).
    const flagged = await db
      .select({
        id: commercePurchases.id,
        providerPaymentId: commercePurchases.providerPaymentId,
        clerkUserId: commercePurchases.clerkUserId,
        commerceProductId: commercePurchases.commerceProductId,
      })
      .from(commercePurchases)
      .where(
        and(
          eq(commercePurchases.provider, options.provider),
          eq(commercePurchases.status, "succeeded"),
        ),
      );
    const productRows = flagged.length
      ? await db
          .select()
          .from(commerceProducts)
          .where(
            inArray(commerceProducts.id, [
              ...new Set(
                flagged.map((p) => p.commerceProductId).filter((x): x is string => !!x),
              ),
            ]),
          )
      : [];
    const productMap = new Map(productRows.map((p) => [p.id, p]));
    for (const purchase of flagged) {
      if (!purchase.clerkUserId || !purchase.commerceProductId) continue;
      const key = productMap.get(purchase.commerceProductId)?.grantsEntitlementKey;
      if (!key) continue;
      const [entitlement] = await db
        .select({ status: entitlements.status })
        .from(entitlements)
        .where(
          and(
            eq(entitlements.clerkUserId, purchase.clerkUserId),
            eq(entitlements.entitlementKey, key),
          ),
        )
        .limit(1);
      if (!entitlement) {
        checked += 1;
        changed += 1;
        await addItem({
          resourceType: "entitlement",
          providerResourceId: purchase.providerPaymentId,
          localResourceId: purchase.id,
          status: "drift_found",
          action: "flagged_for_review",
          notes: `Succeeded purchase has no ${key} entitlement row`,
        });
      }
    }

    const status = errors > 0 ? "completed_with_warnings" : "completed";
    await db
      .update(commerceReconciliationRuns)
      .set({
        status,
        completedAt: new Date(),
        recordsChecked: checked,
        recordsChanged: changed,
        errorsCount: errors,
        summary: `Checked ${checked}, changed ${changed}, errors ${errors}`,
      })
      .where(eq(commerceReconciliationRuns.id, run.id));

    await recordCommerceAudit({
      actorType: "reconciliation",
      actorId: options.actorClerkUserId,
      action: "reconciliation.completed",
      targetType: "reconciliation_run",
      targetId: run.id,
      safeSummary: `Reconciliation ${status}: checked ${checked}, changed ${changed}, errors ${errors}`,
    });

    return { runId: run.id, status, checked, changed, errors };
  } catch (error) {
    logCommerceSafely("reconciliation run", error);
    await db
      .update(commerceReconciliationRuns)
      .set({
        status: "failed",
        completedAt: new Date(),
        recordsChecked: checked,
        recordsChanged: changed,
        errorsCount: errors + 1,
        summary: "Run failed; see logs",
      })
      .where(eq(commerceReconciliationRuns.id, run.id));
    return { runId: run.id, status: "failed", checked, changed, errors: errors + 1 };
  }
}
