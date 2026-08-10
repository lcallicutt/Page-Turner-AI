import "server-only";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCommerceEnv } from "@/lib/env";
import { CommerceError } from "./errors";

/**
 * Admin authorization — the smallest safe server-side mechanism.
 *
 * Admins are configured by ADMIN_CLERK_USER_IDS (comma-separated Clerk
 * user ids), read server-side only. There is deliberately no UI toggle,
 * no client flag, no query parameter, no email comparison — changing who
 * is an admin is a deployment configuration change, which is the right
 * friction for a solo-operator commerce dashboard
 * (docs/admin-commerce.md). Empty configuration means no admins exist.
 */
export function adminClerkUserIds(): Set<string> {
  const raw = getCommerceEnv().ADMIN_CLERK_USER_IDS ?? "";
  return new Set(
    raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export function isAdminClerkUserId(clerkUserId: string | null | undefined): boolean {
  if (!clerkUserId) return false;
  return adminClerkUserIds().has(clerkUserId);
}

/** Page guard: redirects non-admins to the dashboard. */
export async function requireAdminPage(): Promise<{ clerkUserId: string }> {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  if (!isAdminClerkUserId(userId)) redirect("/dashboard");
  return { clerkUserId: userId };
}

/** Action guard: throws a typed error for non-admin callers. */
export async function requireAdminAction(): Promise<{ clerkUserId: string }> {
  const { userId } = await auth();
  if (!userId || !isAdminClerkUserId(userId)) {
    throw new CommerceError("forbidden", "Admin authorization required");
  }
  return { clerkUserId: userId };
}
