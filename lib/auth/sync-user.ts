import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users, userAccess, type User } from "@/db/schema";

/**
 * Ensure a local user row exists for the authenticated Clerk user.
 *
 * Strategy: server-side lazy synchronization. On every authenticated
 * dashboard request we upsert by `clerk_user_id`, which is idempotent and
 * cannot miss events the way an undelivered webhook can. A Clerk webhook can
 * be layered on later for near-real-time profile updates; see
 * docs/architecture.md for the trade-off discussion.
 *
 * Returns null when there is no authenticated Clerk user.
 */
export async function syncCurrentUser(): Promise<User | null> {
  const clerkUser = await currentUser();
  if (!clerkUser) return null;

  const primaryEmail =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)
      ?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    "";

  const db = getDb();

  try {
    const [user] = await db
      .insert(users)
      .values({
        clerkUserId: clerkUser.id,
        email: primaryEmail,
        firstName: clerkUser.firstName,
        lastName: clerkUser.lastName,
      })
      .onConflictDoUpdate({
        target: users.clerkUserId,
        set: {
          email: primaryEmail,
          firstName: clerkUser.firstName,
          lastName: clerkUser.lastName,
          updatedAt: new Date(),
        },
      })
      .returning();

    // Every user gets an access row; defaults represent the free tier.
    await db
      .insert(userAccess)
      .values({ userId: user.id })
      .onConflictDoNothing({ target: userAccess.userId });

    return user;
  } catch (error) {
    // Log a safe message only — never the error payload verbatim, which
    // could contain connection strings or query parameters.
    console.error(
      `[sync-user] Failed to sync user record: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
    throw new Error("Unable to load your account right now. Please try again.");
  }
}

/** Fetch the local user row for a Clerk user id, if it exists. */
export async function findUserByClerkId(clerkUserId: string): Promise<User | null> {
  const db = getDb();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.clerkUserId, clerkUserId))
    .limit(1);
  return user ?? null;
}
