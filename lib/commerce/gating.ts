import "server-only";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCommerceEnv } from "@/lib/env";
import { hasEntitlement } from "./entitlement-service";

/**
 * The one centralized paid-access gate (docs/entitlements.md).
 *
 * Gating is governed by COMMERCE_GATING:
 * - "off" (default): entitlements are recorded but not enforced. This is
 *   the explicit, documented bypass that keeps development, tests, and
 *   every existing account working until the business flips the switch —
 *   enforcement is a launch decision, not a deploy side effect.
 * - "on": paid product features require the entitlement. Public marketing
 *   pages, sign-in/up, legal pages, and the purchase-complete page are
 *   never behind this gate (they never call it).
 *
 * Decisions read the LOCAL entitlements table only — no commerce provider
 * is consulted on a page load, ever.
 */
export function isGatingEnabled(): boolean {
  return getCommerceEnv().COMMERCE_GATING === "on";
}

/**
 * Page-level gate. Signed-out users go to sign-in; signed-in users
 * without the entitlement land on their account page, which explains
 * their access status and how to claim or purchase.
 */
export async function requireEntitlement(entitlementKey: string): Promise<{
  clerkUserId: string;
  entitled: boolean;
}> {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  if (!isGatingEnabled()) {
    return { clerkUserId: userId, entitled: true };
  }

  const entitled = await hasEntitlement(userId, entitlementKey);
  if (!entitled) {
    redirect("/dashboard/account?access=required");
  }
  return { clerkUserId: userId, entitled };
}

/** Non-redirecting variant for API routes and conditional UI. */
export async function checkEntitlement(
  clerkUserId: string,
  entitlementKey: string,
): Promise<boolean> {
  if (!isGatingEnabled()) return true;
  return hasEntitlement(clerkUserId, entitlementKey);
}
