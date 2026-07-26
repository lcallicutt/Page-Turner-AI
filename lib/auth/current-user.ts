import "server-only";
import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/db/schema";

/**
 * Resolve the internal `users.id` for the signed-in Clerk user.
 *
 * This is the only sanctioned way for server code to obtain an owner id.
 * Nothing here reads from request input, so a client cannot influence which
 * user's data is addressed.
 */
export async function getCurrentUserId(): Promise<string | null> {
  const { userId: clerkUserId } = await auth();
  if (!clerkUserId) return null;

  const db = getDb();
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.clerkUserId, clerkUserId))
    .limit(1);

  return user?.id ?? null;
}

/** Same as `getCurrentUserId`, but throws for callers that require a user. */
export async function requireCurrentUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) {
    throw new Error("Not authenticated.");
  }
  return userId;
}
