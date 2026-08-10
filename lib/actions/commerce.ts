"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth, currentUser } from "@clerk/nextjs/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { commerceCustomers, commerceEvents, commercePurchases } from "@/db/schema";
import {
  failure,
  fromZodError,
  logSafely,
  success,
  type ActionResult,
  GENERIC_ERROR,
} from "./action-result";
import { requireAdminAction } from "@/lib/commerce/admin";
import { recordCommerceAudit } from "@/lib/commerce/audit";
import { CommerceError } from "@/lib/commerce/errors";
import { grantEntitlement, revokeEntitlement } from "@/lib/commerce/entitlement-service";
import { claimPurchase } from "@/lib/commerce/identity-service";
import { getCommerceProvider } from "@/lib/commerce/provider-registry";
import { processCommerceEventRow } from "@/lib/commerce/commerce-service";
import { renormalizeStoredEvent } from "@/lib/commerce/renormalize";
import { runReconciliation } from "@/lib/commerce/reconciliation-service";
import { syncProductMapping } from "@/lib/commerce/product-mapping";

/**
 * Commerce server actions. The user-facing action here is the purchase
 * claim; everything else is admin-only, requires a stated reason, and is
 * audited. No action deletes commerce history or user content.
 */

const claimSchema = z.object({ purchaseId: z.string().uuid() });

/**
 * Claim an unmatched purchase for the signed-in user. The verified email
 * list is derived server-side from the Clerk session — the browser
 * contributes nothing but the purchase id, and the service re-verifies
 * everything inside a transaction.
 */
export async function claimPurchaseAction(input: {
  purchaseId: string;
}): Promise<ActionResult<{ entitlementKey: string }>> {
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  const user = await currentUser();
  if (!user) return failure("Please sign in to connect a purchase.");

  const verifiedEmails = user.emailAddresses
    .filter((address) => address.verification?.status === "verified")
    .map((address) => address.emailAddress);

  try {
    const result = await claimPurchase({
      purchaseId: parsed.data.purchaseId,
      clerkUserId: user.id,
      verifiedEmails,
    });
    revalidatePath("/dashboard/account");
    revalidatePath("/dashboard/account/purchases");
    return success(result);
  } catch (error) {
    if (error instanceof CommerceError) {
      if (error.code === "not-found") {
        return failure("That purchase could not be found or is not claimable.");
      }
      if (error.code === "conflict") {
        return failure(
          error.message === "Purchase is already connected to your account"
            ? "This purchase is already connected to your account."
            : "This purchase cannot be claimed right now. Contact support if this seems wrong.",
        );
      }
      if (error.code === "forbidden") {
        return failure("Your account has no verified email address to match against.");
      }
    }
    logSafely("claimPurchaseAction", error);
    return failure(GENERIC_ERROR);
  }
}

const adminReasonSchema = z.object({
  reason: z.string().trim().min(5, "A reason of at least 5 characters is required."),
});

const adminGrantSchema = adminReasonSchema.extend({
  clerkUserId: z.string().trim().min(1),
  entitlementKey: z.enum(["founder_access", "creator_access", "legacy_access"]),
});

/** Admin: manually grant an entitlement, with reason, audited. */
export async function adminGrantEntitlementAction(
  input: z.infer<typeof adminGrantSchema>,
): Promise<ActionResult> {
  const parsed = adminGrantSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    await grantEntitlement({
      clerkUserId: parsed.data.clerkUserId,
      entitlementKey: parsed.data.entitlementKey,
      sourceType: "admin",
      actorType: "admin",
      actorId: admin.clerkUserId,
      reason: parsed.data.reason,
    });
    revalidatePath("/dashboard/admin/commerce/entitlements");
    return success(undefined);
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminGrantEntitlementAction", error);
    return failure(GENERIC_ERROR);
  }
}

const adminRevokeSchema = adminGrantSchema.extend({
  mode: z.enum(["revoke", "suspend"]).default("revoke"),
});

/** Admin: revoke or suspend an entitlement, with reason, audited. */
export async function adminRevokeEntitlementAction(
  input: z.infer<typeof adminRevokeSchema>,
): Promise<ActionResult> {
  const parsed = adminRevokeSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    await revokeEntitlement({
      clerkUserId: parsed.data.clerkUserId,
      entitlementKey: parsed.data.entitlementKey,
      status: parsed.data.mode === "suspend" ? "inactive" : "revoked",
      actorType: "admin",
      actorId: admin.clerkUserId,
      reason: parsed.data.reason,
    });
    revalidatePath("/dashboard/admin/commerce/entitlements");
    return success(undefined);
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminRevokeEntitlementAction", error);
    return failure(GENERIC_ERROR);
  }
}

/** Admin: restore a revoked/suspended entitlement (re-grant), audited. */
export async function adminRestoreEntitlementAction(
  input: z.infer<typeof adminGrantSchema>,
): Promise<ActionResult> {
  const parsed = adminGrantSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    await grantEntitlement({
      clerkUserId: parsed.data.clerkUserId,
      entitlementKey: parsed.data.entitlementKey,
      sourceType: "admin",
      actorType: "admin",
      actorId: admin.clerkUserId,
      reason: `restore: ${parsed.data.reason}`,
    });
    revalidatePath("/dashboard/admin/commerce/entitlements");
    return success(undefined);
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminRestoreEntitlementAction", error);
    return failure(GENERIC_ERROR);
  }
}

const attachSchema = adminReasonSchema.extend({
  purchaseId: z.string().uuid(),
  clerkUserId: z.string().trim().min(1),
});

/**
 * Admin: attach an unclaimed purchase to a user. Uses the same guarded
 * NULL→id update as the self-serve claim so it cannot steal a purchase
 * that was just claimed.
 */
export async function adminAttachPurchaseAction(
  input: z.infer<typeof attachSchema>,
): Promise<ActionResult> {
  const parsed = attachSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    const db = getDb();
    const updated = await db
      .update(commercePurchases)
      .set({ clerkUserId: parsed.data.clerkUserId, updatedAt: new Date() })
      .where(
        and(
          eq(commercePurchases.id, parsed.data.purchaseId),
          eq(commercePurchases.status, "succeeded"),
          // Guard: only unattached purchases can be attached; detach first
          // to re-map. Same NULL→id discipline as the self-serve claim.
          isNull(commercePurchases.clerkUserId),
        ),
      )
      .returning({ id: commercePurchases.id, clerkUserId: commercePurchases.clerkUserId });
    if (updated.length === 0) return failure("Purchase not found or not attachable.");

    await recordCommerceAudit({
      actorType: "admin",
      actorId: admin.clerkUserId,
      action: "purchase.attached",
      targetType: "purchase",
      targetId: parsed.data.purchaseId,
      safeSummary: `Admin attached purchase to user ${parsed.data.clerkUserId}: ${parsed.data.reason}`,
    });
    revalidatePath("/dashboard/admin/commerce/purchases");
    return success(undefined);
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminAttachPurchaseAction", error);
    return failure(GENERIC_ERROR);
  }
}

const detachSchema = adminReasonSchema.extend({
  purchaseId: z.string().uuid(),
});

/** Admin: detach an incorrect purchase↔user mapping, audited. */
export async function adminDetachPurchaseAction(
  input: z.infer<typeof detachSchema>,
): Promise<ActionResult> {
  const parsed = detachSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    const db = getDb();
    const updated = await db
      .update(commercePurchases)
      .set({ clerkUserId: null, updatedAt: new Date() })
      .where(eq(commercePurchases.id, parsed.data.purchaseId))
      .returning({ id: commercePurchases.id });
    if (updated.length === 0) return failure("Purchase not found.");

    await recordCommerceAudit({
      actorType: "admin",
      actorId: admin.clerkUserId,
      action: "purchase.detached",
      targetType: "purchase",
      targetId: parsed.data.purchaseId,
      safeSummary: `Admin detached purchase from its user: ${parsed.data.reason}`,
    });
    revalidatePath("/dashboard/admin/commerce/purchases");
    return success(undefined);
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminDetachPurchaseAction", error);
    return failure(GENERIC_ERROR);
  }
}

const markCustomerSchema = adminReasonSchema.extend({
  customerId: z.string().uuid(),
  matchStatus: z.enum(["needs_review", "unmatched", "detached"]),
});

/** Admin: mark a customer mapping for review / resolve it, audited. */
export async function adminMarkCustomerAction(
  input: z.infer<typeof markCustomerSchema>,
): Promise<ActionResult> {
  const parsed = markCustomerSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    const db = getDb();
    const updated = await db
      .update(commerceCustomers)
      .set({
        matchStatus: parsed.data.matchStatus,
        ...(parsed.data.matchStatus !== "needs_review"
          ? { clerkUserId: null, matchMethod: null, matchedAt: null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(commerceCustomers.id, parsed.data.customerId))
      .returning({ id: commerceCustomers.id });
    if (updated.length === 0) return failure("Customer not found.");

    await recordCommerceAudit({
      actorType: "admin",
      actorId: admin.clerkUserId,
      action: "customer.marked",
      targetType: "customer",
      targetId: parsed.data.customerId,
      safeSummary: `Admin set customer match status to ${parsed.data.matchStatus}: ${parsed.data.reason}`,
    });
    revalidatePath("/dashboard/admin/commerce/customers");
    return success(undefined);
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminMarkCustomerAction", error);
    return failure(GENERIC_ERROR);
  }
}

const retryEventSchema = z.object({ eventId: z.string().uuid() });

/**
 * Admin: retry a failed event by re-normalizing its stored redacted
 * payload through the provider's parser and re-running the processors.
 */
export async function adminRetryEventAction(
  input: z.infer<typeof retryEventSchema>,
): Promise<ActionResult<{ status: string }>> {
  const parsed = retryEventSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    const db = getDb();
    const [event] = await db
      .select()
      .from(commerceEvents)
      .where(eq(commerceEvents.id, parsed.data.eventId))
      .limit(1);
    if (!event) return failure("Event not found.");
    if (event.processingStatus === "processed" || event.processingStatus === "ignored") {
      return failure("Event already reached a terminal state.");
    }

    // Rebuild the normalized event from the stored redacted payload. The
    // payload was verified at ingestion; no signature exists to re-check.
    const provider = getCommerceProvider();
    const stored = event.payloadJson as { id?: string; type?: string; data?: unknown } | null;
    if (!stored?.id || !stored.type) {
      return failure("Event payload is not replayable.");
    }
    const normalized = renormalizeStoredEvent(provider.id, event.providerEventId, stored);
    const result = await processCommerceEventRow(event, normalized);

    await recordCommerceAudit({
      actorType: "admin",
      actorId: admin.clerkUserId,
      action: "event.retried",
      targetType: "event",
      targetId: event.id,
      safeSummary: `Admin retried event ${event.providerEventId}; result ${result.status}`,
    });
    revalidatePath("/dashboard/admin/commerce/events");
    return success({ status: result.status });
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminRetryEventAction", error);
    return failure(GENERIC_ERROR);
  }
}

const reconcileSchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
});

/** Admin: run reconciliation against the provider. */
export async function adminRunReconciliationAction(
  input: z.infer<typeof reconcileSchema>,
): Promise<ActionResult<{ runId: string; status: string; checked: number; changed: number }>> {
  const parsed = reconcileSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    const result = await runReconciliation({
      provider: "whop",
      limit: parsed.data.limit,
      actorClerkUserId: admin.clerkUserId,
    });
    revalidatePath("/dashboard/admin/commerce/reconciliation");
    return success({
      runId: result.runId,
      status: result.status,
      checked: result.checked,
      changed: result.changed,
    });
  } catch (error) {
    if (error instanceof CommerceError && error.code === "forbidden") {
      return failure("Admin authorization required.");
    }
    logSafely("adminRunReconciliationAction", error);
    return failure(GENERIC_ERROR);
  }
}

const syncProductSchema = z.object({ internalKey: z.string().trim().min(1) });

/** Admin: refresh a product mapping's display snapshot from the provider. */
export async function adminSyncProductAction(
  input: z.infer<typeof syncProductSchema>,
): Promise<ActionResult> {
  const parsed = syncProductSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);

  try {
    const admin = await requireAdminAction();
    await syncProductMapping(parsed.data.internalKey, admin.clerkUserId);
    revalidatePath("/dashboard/admin/commerce/products");
    return success(undefined);
  } catch (error) {
    if (error instanceof CommerceError) {
      if (error.code === "forbidden") return failure("Admin authorization required.");
      if (error.code === "not-configured")
        return failure("Commerce is not configured in this environment.");
      if (error.code === "not-found")
        return failure("Product mapping or provider product not found.");
    }
    logSafely("adminSyncProductAction", error);
    return failure(GENERIC_ERROR);
  }
}

/** Recent event rows for the admin events page. */
export async function adminListRecentEvents(limit = 50) {
  await requireAdminAction();
  const db = getDb();
  return db.select().from(commerceEvents).orderBy(desc(commerceEvents.receivedAt)).limit(limit);
}

/** Verified emails of the signed-in user, derived server-side. */
export async function getSessionVerifiedEmails(): Promise<string[]> {
  const { userId } = await auth();
  if (!userId) return [];
  const user = await currentUser();
  if (!user) return [];
  return user.emailAddresses
    .filter((address) => address.verification?.status === "verified")
    .map((address) => address.emailAddress);
}
