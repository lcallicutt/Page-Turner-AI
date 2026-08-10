import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import {
  commerceCustomers,
  commerceMemberships,
  commerceProducts,
  commercePurchases,
  commerceEvents,
  type CommerceCustomerRow,
  type CommerceEventRow,
  type CommerceProductRow,
  type CommerceProviderId,
  type CommercePurchaseRow,
} from "@/db/schema";
import { recordCommerceAudit } from "./audit";
import { CommerceError, logCommerceSafely } from "./errors";
import {
  grantEntitlement,
  recomputeEntitlementsForUser,
  revokeEntitlement,
} from "./entitlement-service";
import { attemptAutoMatch } from "./identity-service";
import type {
  NormalizedCommerceEvent,
  NormalizedCustomer,
  NormalizedMembership,
  NormalizedPurchase,
  PurchaseStatus,
} from "./types";

/**
 * Commerce event ingestion and processing.
 *
 * Design rules (docs/whop-webhooks.md):
 * - Events persist BEFORE processing; `(provider, provider_event_id)`
 *   unique makes redelivery a no-op once a terminal status is reached.
 * - Whop does not guarantee ordering, so processors are current-state
 *   upserts keyed by provider ids. A membership.activated arriving before
 *   its payment.succeeded creates rows that the payment fills in later;
 *   a stale payment.created can never downgrade a succeeded purchase
 *   (status changes are rank-guarded).
 * - Every path is replay-safe: reprocessing a processed event, or the
 *   same state arriving twice, converges on identical rows and never
 *   double-grants (entitlement grants are upserts on (user, key)).
 */

export function stablePayloadHash(rawBody: string): string {
  return createHash("sha256").update(rawBody).digest("hex");
}

/**
 * Monotonic rank for webhook-driven status updates. Refund and dispute
 * PROCESSORS set statuses explicitly (they carry their own truth); this
 * rank only stops stale, out-of-order payment events from regressing a
 * purchase (e.g. a redelivered "pending" after "succeeded").
 */
export const STATUS_RANK: Record<PurchaseStatus, number> = {
  pending: 0,
  failed: 1,
  succeeded: 2,
  partially_refunded: 3,
  disputed: 4,
  refunded: 5,
  reversed: 6,
};

export async function resolveProductMapping(
  provider: CommerceProviderId,
  providerProductId: string | null,
): Promise<CommerceProductRow | null> {
  if (!providerProductId) return null;
  const db = getDb();
  const [row] = await db
    .select()
    .from(commerceProducts)
    .where(
      and(
        eq(commerceProducts.provider, provider),
        eq(commerceProducts.providerProductId, providerProductId),
      ),
    )
    .limit(1);
  // Recognition is by provider product id ONLY. An inactive mapping does
  // not grant; there is deliberately no fallback by name or price.
  return row && row.isActive === 1 ? row : null;
}

export async function upsertCustomer(
  provider: CommerceProviderId,
  customer: NormalizedCustomer,
): Promise<CommerceCustomerRow> {
  const db = getDb();
  const [row] = await db
    .insert(commerceCustomers)
    .values({
      provider,
      providerCustomerId: customer.providerCustomerId,
      emailNormalized: customer.emailNormalized,
      displayName: customer.displayName,
    })
    .onConflictDoUpdate({
      target: [commerceCustomers.provider, commerceCustomers.providerCustomerId],
      set: {
        // Refresh contact fields; NEVER touch match fields here — matching
        // has its own audited paths.
        emailNormalized: customer.emailNormalized,
        displayName: customer.displayName,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

export async function upsertPurchase(
  provider: CommerceProviderId,
  purchase: NormalizedPurchase,
  links: {
    commerceCustomerId?: string | null;
    commerceProductId?: string | null;
    clerkUserId?: string | null;
  },
): Promise<CommercePurchaseRow> {
  const db = getDb();

  const [row] = await db
    .insert(commercePurchases)
    .values({
      provider,
      providerPaymentId: purchase.providerPaymentId,
      providerCustomerId: purchase.providerCustomerId,
      commerceCustomerId: links.commerceCustomerId ?? null,
      commerceProductId: links.commerceProductId ?? null,
      providerProductId: purchase.providerProductId,
      providerPlanId: purchase.providerPlanId,
      clerkUserId: links.clerkUserId ?? null,
      status: purchase.status,
      amountMinor: purchase.amountMinor,
      currency: purchase.currency,
      billingType: purchase.billingType,
      purchasedAt: purchase.purchasedAt,
      refundedAt: purchase.refundedAt,
      metadata: purchase.metadata,
    })
    .onConflictDoUpdate({
      target: [commercePurchases.provider, commercePurchases.providerPaymentId],
      set: {
        // Links fill in as they become known but never null out.
        providerCustomerId: sql`coalesce(excluded.provider_customer_id, ${commercePurchases.providerCustomerId})`,
        commerceCustomerId: sql`coalesce(excluded.commerce_customer_id, ${commercePurchases.commerceCustomerId})`,
        commerceProductId: sql`coalesce(excluded.commerce_product_id, ${commercePurchases.commerceProductId})`,
        providerProductId: sql`coalesce(excluded.provider_product_id, ${commercePurchases.providerProductId})`,
        providerPlanId: sql`coalesce(excluded.provider_plan_id, ${commercePurchases.providerPlanId})`,
        clerkUserId: sql`coalesce(${commercePurchases.clerkUserId}, excluded.clerk_user_id)`,
        // Rank-guarded: stale events cannot downgrade the status.
        status: sql`case when ${statusRankSql("excluded.status")} >= ${statusRankSql(`${tableName()}.status`)} then excluded.status else ${commercePurchases.status} end`,
        amountMinor: sql`excluded.amount_minor`,
        currency: sql`excluded.currency`,
        billingType: sql`excluded.billing_type`,
        purchasedAt: sql`coalesce(excluded.purchased_at, ${commercePurchases.purchasedAt})`,
        refundedAt: sql`coalesce(excluded.refunded_at, ${commercePurchases.refundedAt})`,
        metadata: sql`coalesce(excluded.metadata, ${commercePurchases.metadata})`,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

function tableName(): string {
  return '"commerce_purchases"';
}

/** SQL expression ranking a purchase-status value for the upsert guard. */
function statusRankSql(column: string) {
  return sql.raw(
    `case ${column}::text ` +
      `when 'pending' then 0 when 'failed' then 1 when 'succeeded' then 2 ` +
      `when 'partially_refunded' then 3 when 'disputed' then 4 ` +
      `when 'refunded' then 5 when 'reversed' then 6 else 0 end`,
  );
}

export async function upsertMembership(
  provider: CommerceProviderId,
  membership: NormalizedMembership,
  links: {
    commerceCustomerId?: string | null;
    commerceProductId?: string | null;
    clerkUserId?: string | null;
  },
) {
  const db = getDb();
  const [row] = await db
    .insert(commerceMemberships)
    .values({
      provider,
      providerMembershipId: membership.providerMembershipId,
      commerceCustomerId: links.commerceCustomerId ?? null,
      commerceProductId: links.commerceProductId ?? null,
      clerkUserId: links.clerkUserId ?? null,
      status: membership.status,
      providerStatus: membership.providerStatus,
      startsAt: membership.startsAt,
      endsAt: membership.endsAt,
      cancelAtPeriodEnd: membership.cancelAtPeriodEnd ? 1 : 0,
      deactivatedAt: membership.status === "canceled" ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: [commerceMemberships.provider, commerceMemberships.providerMembershipId],
      set: {
        commerceCustomerId: sql`coalesce(excluded.commerce_customer_id, ${commerceMemberships.commerceCustomerId})`,
        commerceProductId: sql`coalesce(excluded.commerce_product_id, ${commerceMemberships.commerceProductId})`,
        clerkUserId: sql`coalesce(${commerceMemberships.clerkUserId}, excluded.clerk_user_id)`,
        status: sql`excluded.status`,
        providerStatus: sql`excluded.provider_status`,
        startsAt: sql`coalesce(excluded.starts_at, ${commerceMemberships.startsAt})`,
        endsAt: sql`coalesce(excluded.ends_at, ${commerceMemberships.endsAt})`,
        cancelAtPeriodEnd: sql`excluded.cancel_at_period_end`,
        deactivatedAt: sql`coalesce(${commerceMemberships.deactivatedAt}, excluded.deactivated_at)`,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

export interface IngestResult {
  eventId: string;
  status: CommerceEventRow["processingStatus"];
  duplicate: boolean;
}

/**
 * Persist and process one verified event. The only entry point for
 * webhook deliveries and admin retries.
 */
export async function ingestCommerceEvent(
  event: NormalizedCommerceEvent,
  rawBodyForHash: string,
): Promise<IngestResult> {
  const db = getDb();
  const payloadHash = stablePayloadHash(rawBodyForHash);

  // 1. Persist-first, idempotently.
  const inserted = await db
    .insert(commerceEvents)
    .values({
      provider: event.provider,
      providerEventId: event.providerEventId,
      eventType: event.eventType,
      apiVersion: event.apiVersion,
      resourceId: event.resourceId,
      payloadHash,
      payloadJson: event.redactedPayload,
      processingStatus: "received",
    })
    .onConflictDoNothing({
      target: [commerceEvents.provider, commerceEvents.providerEventId],
    })
    .returning();

  let row: CommerceEventRow;
  if (inserted.length > 0) {
    row = inserted[0];
  } else {
    const [existing] = await db
      .select()
      .from(commerceEvents)
      .where(
        and(
          eq(commerceEvents.provider, event.provider),
          eq(commerceEvents.providerEventId, event.providerEventId),
        ),
      )
      .limit(1);
    if (!existing) {
      throw new CommerceError("provider-error", "Event row disappeared during ingestion");
    }
    // Terminal statuses: acknowledge the redelivery without reprocessing.
    if (existing.processingStatus === "processed" || existing.processingStatus === "ignored") {
      return { eventId: existing.id, status: existing.processingStatus, duplicate: true };
    }
    row = existing;
  }

  return processCommerceEventRow(row, event);
}

/**
 * Run the processors for a persisted event row. Also used by the admin
 * "retry failed event" action, which re-normalizes from the stored
 * redacted payload.
 */
export async function processCommerceEventRow(
  row: CommerceEventRow,
  event: NormalizedCommerceEvent,
): Promise<IngestResult> {
  const db = getDb();

  await db
    .update(commerceEvents)
    .set({
      processingStatus: "processing",
      attemptCount: sql`${commerceEvents.attemptCount} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(commerceEvents.id, row.id));

  try {
    let outcome: "processed" | "ignored";
    switch (event.kind) {
      case "payment":
        outcome = await processPaymentEvent(event);
        break;
      case "membership":
        outcome = await processMembershipEvent(event);
        break;
      case "refund":
        outcome = await processRefundEvent(event);
        break;
      case "dispute":
        outcome = await processDisputeEvent(event);
        break;
      default:
        // Unknown event types are persisted and ignored — never a crash,
        // never a grant.
        outcome = "ignored";
    }

    await db
      .update(commerceEvents)
      .set({
        processingStatus: outcome,
        processedAt: new Date(),
        lastErrorCode: null,
        lastErrorMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(commerceEvents.id, row.id));

    return { eventId: row.id, status: outcome, duplicate: false };
  } catch (error) {
    logCommerceSafely(`process ${event.eventType}`, error);
    const code = error instanceof CommerceError ? error.code : "processing-error";
    const message =
      error instanceof CommerceError
        ? error.message
        : error instanceof Error
          ? error.name
          : "UnknownError";
    await db
      .update(commerceEvents)
      .set({
        processingStatus: "failed",
        lastErrorCode: code,
        lastErrorMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(commerceEvents.id, row.id));
    return { eventId: row.id, status: "failed", duplicate: false };
  }
}

/**
 * payment.* — upsert customer + purchase, resolve the product by provider
 * id, attempt the safe identity match, and for a recognized product with
 * a matched user and a SUCCEEDED payment, grant the mapped entitlement.
 * Unmatched buyers stay pending: the purchase is stored and claimable.
 */
async function processPaymentEvent(
  event: NormalizedCommerceEvent,
): Promise<"processed" | "ignored"> {
  const purchase = event.purchase;
  if (!purchase) return "ignored";

  let customerRow: CommerceCustomerRow | null = null;
  let clerkUserId: string | null = null;
  if (purchase.customer) {
    customerRow = await upsertCustomer(event.provider, purchase.customer);
    const match = await attemptAutoMatch(customerRow);
    clerkUserId = match.outcome === "matched" ? match.clerkUserId : null;
  }

  const product = await resolveProductMapping(event.provider, purchase.providerProductId);

  const purchaseRow = await upsertPurchase(event.provider, purchase, {
    commerceCustomerId: customerRow?.id ?? null,
    commerceProductId: product?.id ?? null,
    clerkUserId,
  });

  const effectiveUser = purchaseRow.clerkUserId;
  if (purchaseRow.status === "succeeded" && product?.grantsEntitlementKey && effectiveUser) {
    await grantEntitlement({
      clerkUserId: effectiveUser,
      entitlementKey: product.grantsEntitlementKey,
      sourceType: "purchase",
      sourceId: purchaseRow.id,
      sourceProvider: event.provider,
      actorType: "webhook",
      actorId: event.providerEventId,
      reason: `verified ${event.eventType} for ${product.internalKey}`,
    });
  }

  await recordCommerceAudit({
    actorType: "webhook",
    actorId: event.providerEventId,
    action: `payment.${purchaseRow.status}`,
    targetType: "purchase",
    targetId: purchaseRow.id,
    safeSummary: `Payment ${purchase.providerPaymentId} recorded as ${purchaseRow.status}${product ? ` for ${product.internalKey}` : " (unmapped product)"}${effectiveUser ? ` (user ${effectiveUser})` : " (unmatched)"}`,
  });

  return "processed";
}

/**
 * membership.* — store current membership state. Entitlement effects are
 * gated on billing type:
 * - recurring (future Creator plan): active membership on a mapped
 *   product grants; deactivation recomputes (access runs to ends_at).
 * - one_time (Founder): membership records are stored, but Founder
 *   access derives from the successful PAYMENT — a membership
 *   deactivation alone never revokes it (docs/founder-access.md).
 */
async function processMembershipEvent(
  event: NormalizedCommerceEvent,
): Promise<"processed" | "ignored"> {
  const membership = event.membership;
  if (!membership) return "ignored";

  let customerRow: CommerceCustomerRow | null = null;
  let clerkUserId: string | null = null;
  if (membership.customer) {
    customerRow = await upsertCustomer(event.provider, membership.customer);
    const match = await attemptAutoMatch(customerRow);
    clerkUserId = match.outcome === "matched" ? match.clerkUserId : null;
  }

  const product = await resolveProductMapping(event.provider, membership.providerProductId);

  const membershipRow = await upsertMembership(event.provider, membership, {
    commerceCustomerId: customerRow?.id ?? null,
    commerceProductId: product?.id ?? null,
    clerkUserId,
  });

  const effectiveUser = membershipRow.clerkUserId;
  if (
    membership.billingType === "recurring" &&
    product?.grantsEntitlementKey &&
    effectiveUser
  ) {
    if (membershipRow.status === "active") {
      await grantEntitlement({
        clerkUserId: effectiveUser,
        entitlementKey: product.grantsEntitlementKey,
        sourceType: "membership",
        sourceId: membershipRow.id,
        sourceProvider: event.provider,
        endsAt: membershipRow.endsAt,
        actorType: "webhook",
        actorId: event.providerEventId,
        reason: `membership active for ${product.internalKey}`,
      });
    } else {
      // Deactivation/cancellation: recompute — access is retained through
      // the paid-through period via the entitlement's ends_at.
      await recomputeEntitlementsForUser(effectiveUser, {
        actorType: "webhook",
        actorId: event.providerEventId,
        reason: `membership ${membershipRow.status} for ${product.internalKey}`,
      });
    }
  }

  await recordCommerceAudit({
    actorType: "webhook",
    actorId: event.providerEventId,
    action: `membership.${membershipRow.status}`,
    targetType: "membership",
    targetId: membershipRow.id,
    safeSummary: `Membership ${membership.providerMembershipId} recorded as ${membershipRow.status} (${membership.billingType})`,
  });

  return "processed";
}

/**
 * refund.* — idempotent by provider refund/payment ids. Policy
 * (docs/refunds-and-disputes.md):
 * - FULL refund (succeeded, amount ≥ purchase amount): purchase →
 *   refunded; the granted entitlement is revoked with an explicit
 *   reason. Admin restore remains available.
 * - PARTIAL refund: purchase → partially_refunded; the entitlement is
 *   NOT touched — the purchase is flagged for human review instead.
 * - Non-succeeded refund states only update bookkeeping.
 * - No refund path ever deletes user content.
 */
async function processRefundEvent(
  event: NormalizedCommerceEvent,
): Promise<"processed" | "ignored"> {
  const refund = event.refund;
  if (!refund?.providerPaymentId) return "ignored";

  const db = getDb();
  const [purchase] = await db
    .select()
    .from(commercePurchases)
    .where(
      and(
        eq(commercePurchases.provider, event.provider),
        eq(commercePurchases.providerPaymentId, refund.providerPaymentId),
      ),
    )
    .limit(1);
  if (!purchase) {
    // Refund for a payment we have not seen — park for review; the
    // reconciliation pass will pull the payment.
    await recordCommerceAudit({
      actorType: "webhook",
      actorId: event.providerEventId,
      action: "refund.orphan",
      targetType: "purchase",
      targetId: null,
      safeSummary: `Refund ${refund.providerRefundId} references unknown payment ${refund.providerPaymentId}`,
    });
    return "processed";
  }

  if (refund.status !== "succeeded") {
    await recordCommerceAudit({
      actorType: "webhook",
      actorId: event.providerEventId,
      action: `refund.${refund.status}`,
      targetType: "purchase",
      targetId: purchase.id,
      safeSummary: `Refund ${refund.providerRefundId} on payment ${purchase.providerPaymentId} is ${refund.status}; no entitlement change`,
    });
    return "processed";
  }

  const isFull = refund.amountMinor >= purchase.amountMinor && purchase.amountMinor > 0;
  const newStatus = isFull ? "refunded" : "partially_refunded";

  await db
    .update(commercePurchases)
    .set({
      status: newStatus,
      refundedAt: refund.createdAt ?? new Date(),
      updatedAt: new Date(),
    })
    .where(eq(commercePurchases.id, purchase.id));

  if (isFull && purchase.clerkUserId && purchase.commerceProductId) {
    const [product] = await db
      .select()
      .from(commerceProducts)
      .where(eq(commerceProducts.id, purchase.commerceProductId))
      .limit(1);
    if (product?.grantsEntitlementKey) {
      await revokeEntitlement({
        clerkUserId: purchase.clerkUserId,
        entitlementKey: product.grantsEntitlementKey,
        status: "revoked",
        actorType: "webhook",
        actorId: event.providerEventId,
        reason: `full refund of ${purchase.providerPaymentId} (policy default; admin restore available)`,
      });
    }
  }

  await recordCommerceAudit({
    actorType: "webhook",
    actorId: event.providerEventId,
    action: isFull ? "refund.full" : "refund.partial.needs_review",
    targetType: "purchase",
    targetId: purchase.id,
    safeSummary: isFull
      ? `Full refund on ${purchase.providerPaymentId}; entitlement revoked per policy`
      : `Partial refund on ${purchase.providerPaymentId}; flagged for review, entitlement unchanged`,
  });

  return "processed";
}

/**
 * dispute.* — policy (docs/refunds-and-disputes.md): an OPEN dispute
 * suspends the granted entitlement (status "inactive" — reversible, not
 * a revocation) and marks the purchase disputed. A dispute concluded in
 * the seller's favor restores the purchase to succeeded and recomputes;
 * concluded against the seller marks the purchase reversed and revokes.
 * Nothing here is irreversible, and user content is never touched.
 */
async function processDisputeEvent(
  event: NormalizedCommerceEvent,
): Promise<"processed" | "ignored"> {
  const dispute = event.dispute;
  if (!dispute?.providerPaymentId) return "ignored";

  const db = getDb();
  const [purchase] = await db
    .select()
    .from(commercePurchases)
    .where(
      and(
        eq(commercePurchases.provider, event.provider),
        eq(commercePurchases.providerPaymentId, dispute.providerPaymentId),
      ),
    )
    .limit(1);
  if (!purchase) {
    await recordCommerceAudit({
      actorType: "webhook",
      actorId: event.providerEventId,
      action: "dispute.orphan",
      targetType: "purchase",
      targetId: null,
      safeSummary: `Dispute ${dispute.providerDisputeId} references unknown payment ${dispute.providerPaymentId}`,
    });
    return "processed";
  }

  const [product] = purchase.commerceProductId
    ? await db
        .select()
        .from(commerceProducts)
        .where(eq(commerceProducts.id, purchase.commerceProductId))
        .limit(1)
    : [null];

  if (!dispute.resolved) {
    await db
      .update(commercePurchases)
      .set({
        status: "disputed",
        disputedAt: dispute.createdAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(commercePurchases.id, purchase.id));
    if (purchase.clerkUserId && product?.grantsEntitlementKey) {
      await revokeEntitlement({
        clerkUserId: purchase.clerkUserId,
        entitlementKey: product.grantsEntitlementKey,
        status: "inactive",
        actorType: "webhook",
        actorId: event.providerEventId,
        reason: `dispute ${dispute.providerDisputeId} opened; suspended pending review`,
      });
    }
  } else if (dispute.wonBySeller) {
    await db
      .update(commercePurchases)
      .set({ status: "succeeded", updatedAt: new Date() })
      .where(eq(commercePurchases.id, purchase.id));
    if (purchase.clerkUserId) {
      await recomputeEntitlementsForUser(purchase.clerkUserId, {
        actorType: "webhook",
        actorId: event.providerEventId,
        reason: `dispute ${dispute.providerDisputeId} resolved in seller's favor`,
      });
    }
  } else {
    await db
      .update(commercePurchases)
      .set({ status: "reversed", updatedAt: new Date() })
      .where(eq(commercePurchases.id, purchase.id));
    if (purchase.clerkUserId && product?.grantsEntitlementKey) {
      await revokeEntitlement({
        clerkUserId: purchase.clerkUserId,
        entitlementKey: product.grantsEntitlementKey,
        status: "revoked",
        actorType: "webhook",
        actorId: event.providerEventId,
        reason: `dispute ${dispute.providerDisputeId} concluded against the seller`,
      });
    }
  }

  await recordCommerceAudit({
    actorType: "webhook",
    actorId: event.providerEventId,
    action: dispute.resolved
      ? dispute.wonBySeller
        ? "dispute.resolved.won"
        : "dispute.resolved.lost"
      : "dispute.opened",
    targetType: "purchase",
    targetId: purchase.id,
    safeSummary: `Dispute ${dispute.providerDisputeId} (${dispute.status}) on payment ${purchase.providerPaymentId}`,
  });

  return "processed";
}
