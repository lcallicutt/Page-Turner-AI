import "server-only";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

/**
 * Server-side guard for protected pages and actions. Always derive identity
 * here — never trust a user id sent from the browser.
 */
export async function requireAuth() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }
  return { clerkUserId: userId };
}
