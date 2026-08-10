import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { clerkClient } from "@clerk/nextjs/server";
import { getDb } from "@/lib/db";
import {
  commerceCustomers,
  commerceProducts,
  commercePurchases,
  type CommerceCustomerRow,
} from "@/db/schema";
import { recordCommerceAudit } from "./audit";
import { CommerceError, logCommerceSafely } from "./errors";
import { grantEntitlement } from "./entitlement-service";

/**
 * Identity matching between commerce customers and Clerk accounts.
 *
 * The rules are deliberately conservative — a wrong grant is worse than a
 * pending one:
 * - Auto-match ONLY when the purchase email, normalized, belongs to
 *   exactly one Clerk account AND that account has VERIFIED the address.
 * - No Clerk user → stays unmatched (the claim flow or a later retry
 *   picks it up).
 * - More than one candidate account → needs_review; never guess.
 * - A customer already linked to a different user → conflict; never
 *   silently re-link, and never merge accounts.
 */

export function normalizeEmailAddress(email: string | null | undefined): string | null {
  const trimmed = email?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

export interface ClerkEmailMatch {
  clerkUserId: string;
  verified: boolean;
}

/**
 * All Clerk accounts holding this email address, with per-account
 * verification status for that address. Uses Clerk's backend API —
 * webhook and reconciliation contexts have no session, so this cannot
 * come from `auth()`. Tests mock this module or @clerk/nextjs/server.
 */
export async function findClerkAccountsByEmail(
  emailNormalized: string,
): Promise<ClerkEmailMatch[]> {
  const client = await clerkClient();
  const { data } = await client.users.getUserList({
    emailAddress: [emailNormalized],
    limit: 10,
  });
  return data.map((user) => ({
    clerkUserId: user.id,
    verified: user.emailAddresses.some(
      (address) =>
        normalizeEmailAddress(address.emailAddress) === emailNormalized &&
        address.verification?.status === "verified",
    ),
  }));
}

export type AutoMatchOutcome = "matched" | "unmatched" | "needs_review" | "conflict";

/**
 * Attempt the safe automatic match for one commerce customer. Mutates the
 * customer row's match fields and returns the outcome. Never grants an
 * entitlement itself — callers decide what a match means.
 */
export async function attemptAutoMatch(
  customer: CommerceCustomerRow,
): Promise<{ outcome: AutoMatchOutcome; clerkUserId: string | null }> {
  const db = getDb();

  if (customer.clerkUserId && customer.matchStatus === "matched") {
    return { outcome: "matched", clerkUserId: customer.clerkUserId };
  }
  if (!customer.emailNormalized) {
    return { outcome: "unmatched", clerkUserId: null };
  }

  let candidates: ClerkEmailMatch[];
  try {
    candidates = await findClerkAccountsByEmail(customer.emailNormalized);
  } catch (error) {
    // Clerk being unreachable must not fail webhook processing; the
    // purchase stays unmatched and reconciliation retries later.
    logCommerceSafely("attemptAutoMatch clerk lookup", error);
    return { outcome: "unmatched", clerkUserId: null };
  }

  if (candidates.length === 0) {
    return { outcome: "unmatched", clerkUserId: null };
  }
  if (candidates.length > 1) {
    await db
      .update(commerceCustomers)
      .set({ matchStatus: "needs_review", updatedAt: new Date() })
      .where(eq(commerceCustomers.id, customer.id));
    return { outcome: "needs_review", clerkUserId: null };
  }

  const [candidate] = candidates;
  if (!candidate.verified) {
    // One account, but the address is unverified there — never auto-match.
    return { outcome: "unmatched", clerkUserId: null };
  }
  if (customer.clerkUserId && customer.clerkUserId !== candidate.clerkUserId) {
    await db
      .update(commerceCustomers)
      .set({ matchStatus: "conflict", updatedAt: new Date() })
      .where(eq(commerceCustomers.id, customer.id));
    return { outcome: "conflict", clerkUserId: null };
  }

  await db
    .update(commerceCustomers)
    .set({
      clerkUserId: candidate.clerkUserId,
      matchStatus: "matched",
      matchMethod: "verified_email",
      matchedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(commerceCustomers.id, customer.id));

  await recordCommerceAudit({
    actorType: "system",
    action: "customer.matched",
    targetType: "customer",
    targetId: customer.id,
    safeSummary: `Customer ${customer.providerCustomerId} matched to user ${candidate.clerkUserId} by verified email`,
  });

  return { outcome: "matched", clerkUserId: candidate.clerkUserId };
}

/** A purchase the signed-in user could claim, shown on the account page. */
export interface ClaimablePurchase {
  purchaseId: string;
  productName: string | null;
  amountMinor: number;
  currency: string;
  purchasedAt: Date | null;
}

/**
 * Unclaimed, succeeded purchases whose customer email matches one of the
 * user's VERIFIED emails. Never exposes other buyers' purchases: the email
 * comparison is exact on normalized strings the server derived itself.
 */
export async function listClaimablePurchases(
  verifiedEmails: string[],
): Promise<ClaimablePurchase[]> {
  const normalized = verifiedEmails
    .map((email) => normalizeEmailAddress(email))
    .filter((email): email is string => !!email);
  if (normalized.length === 0) return [];

  const db = getDb();
  const rows = await db
    .select({
      purchaseId: commercePurchases.id,
      amountMinor: commercePurchases.amountMinor,
      currency: commercePurchases.currency,
      purchasedAt: commercePurchases.purchasedAt,
      customerEmail: commerceCustomers.emailNormalized,
      customerClerkId: commerceCustomers.clerkUserId,
      productName: commerceProducts.name,
    })
    .from(commercePurchases)
    .leftJoin(commerceCustomers, eq(commercePurchases.commerceCustomerId, commerceCustomers.id))
    .leftJoin(commerceProducts, eq(commercePurchases.commerceProductId, commerceProducts.id))
    .where(
      and(eq(commercePurchases.status, "succeeded"), isNull(commercePurchases.clerkUserId)),
    );

  return rows
    .filter(
      (row) =>
        row.customerEmail &&
        normalized.includes(row.customerEmail) &&
        // A customer row linked to someone else is a conflict, not a claim.
        !row.customerClerkId,
    )
    .map((row) => ({
      purchaseId: row.purchaseId,
      productName: row.productName,
      amountMinor: row.amountMinor,
      currency: row.currency,
      purchasedAt: row.purchasedAt,
    }));
}

/**
 * Claim one purchase for the signed-in user. Verification chain:
 *
 * 1. The caller (a server action) authenticated the Clerk user and
 *    derived their VERIFIED emails server-side — nothing here trusts the
 *    browser.
 * 2. The purchase must exist, be succeeded, and its customer's normalized
 *    email must exactly match one of those verified emails.
 * 3. The customer mapping must be compatible (not linked to another user).
 * 4. The product mapping must exist and grant an entitlement.
 * 5. The decisive step is a guarded UPDATE — `clerk_user_id IS NULL` in
 *    the WHERE clause — inside a transaction, so two concurrent claims
 *    can never both win; the loser's update matches zero rows.
 *
 * On success: purchase attached, customer matched (manual_claim), and the
 * mapped entitlement granted, all atomically.
 */
export async function claimPurchase(input: {
  purchaseId: string;
  clerkUserId: string;
  verifiedEmails: string[];
}): Promise<{ entitlementKey: string }> {
  const normalized = input.verifiedEmails
    .map((email) => normalizeEmailAddress(email))
    .filter((email): email is string => !!email);
  if (normalized.length === 0) {
    throw new CommerceError("forbidden", "No verified email on the signed-in account");
  }

  const db = getDb();
  return db.transaction(async (tx) => {
    const [purchase] = await tx
      .select()
      .from(commercePurchases)
      .where(eq(commercePurchases.id, input.purchaseId))
      .for("update")
      .limit(1);

    if (!purchase || purchase.status !== "succeeded") {
      throw new CommerceError("not-found", "Purchase not found");
    }
    if (purchase.clerkUserId) {
      throw new CommerceError(
        purchase.clerkUserId === input.clerkUserId ? "conflict" : "not-found",
        purchase.clerkUserId === input.clerkUserId
          ? "Purchase is already connected to your account"
          : "Purchase not found",
      );
    }
    if (!purchase.commerceCustomerId) {
      throw new CommerceError("conflict", "Purchase has no customer record yet");
    }

    const [customer] = await tx
      .select()
      .from(commerceCustomers)
      .where(eq(commerceCustomers.id, purchase.commerceCustomerId))
      .for("update")
      .limit(1);

    if (!customer?.emailNormalized || !normalized.includes(customer.emailNormalized)) {
      // Same response as a missing purchase — no probing for other
      // buyers' purchase details.
      throw new CommerceError("not-found", "Purchase not found");
    }
    if (customer.clerkUserId && customer.clerkUserId !== input.clerkUserId) {
      throw new CommerceError("not-found", "Purchase not found");
    }

    if (!purchase.commerceProductId) {
      throw new CommerceError("conflict", "Purchase is not mapped to a product yet");
    }
    const [product] = await tx
      .select()
      .from(commerceProducts)
      .where(eq(commerceProducts.id, purchase.commerceProductId))
      .limit(1);
    if (!product?.grantsEntitlementKey) {
      throw new CommerceError("conflict", "Purchase's product grants no entitlement");
    }

    // The race decider: only one concurrent claimant can flip NULL → id.
    const updated = await tx
      .update(commercePurchases)
      .set({ clerkUserId: input.clerkUserId, updatedAt: new Date() })
      .where(and(eq(commercePurchases.id, purchase.id), isNull(commercePurchases.clerkUserId)))
      .returning({ id: commercePurchases.id });
    if (updated.length === 0) {
      throw new CommerceError("conflict", "Purchase was just claimed");
    }

    await tx
      .update(commerceCustomers)
      .set({
        clerkUserId: input.clerkUserId,
        matchStatus: "matched",
        matchMethod: "manual_claim",
        matchedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(commerceCustomers.id, customer.id));

    await grantEntitlement(
      {
        clerkUserId: input.clerkUserId,
        entitlementKey: product.grantsEntitlementKey,
        sourceType: "purchase",
        sourceId: purchase.id,
        sourceProvider: purchase.provider,
        actorType: "user",
        actorId: input.clerkUserId,
        reason: "purchase claimed with verified email",
      },
      tx,
    );

    await recordCommerceAudit(
      {
        actorType: "user",
        actorId: input.clerkUserId,
        action: "purchase.claimed",
        targetType: "purchase",
        targetId: purchase.id,
        safeSummary: `Purchase ${purchase.providerPaymentId} claimed by user ${input.clerkUserId} via verified email`,
      },
      tx,
    );

    return { entitlementKey: product.grantsEntitlementKey };
  });
}
