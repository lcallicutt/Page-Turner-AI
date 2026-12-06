import "server-only";
import { getDb, type DbExecutor } from "@/lib/db";
import { commerceAuditEvents } from "@/db/schema";
import { logCommerceSafely } from "./errors";

export type CommerceActorType = "webhook" | "system" | "user" | "admin" | "reconciliation";

/**
 * Append one commerce audit row. Summaries are composed by callers from
 * known-safe fields (ids, statuses, keys) — never from payloads or
 * exceptions. Auditing must never break the operation it describes, so
 * failures are logged (name-only) and swallowed unless the caller passed
 * its own transaction, in which case the error propagates so the
 * transaction can decide.
 */
export async function recordCommerceAudit(
  entry: {
    actorType: CommerceActorType;
    actorId?: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    safeSummary: string;
  },
  executor?: DbExecutor,
): Promise<void> {
  const insert = (db: DbExecutor) =>
    db.insert(commerceAuditEvents).values({
      actorType: entry.actorType,
      actorId: entry.actorId ?? null,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      safeSummary: entry.safeSummary,
    });

  if (executor) {
    await insert(executor);
    return;
  }
  try {
    await insert(getDb());
  } catch (error) {
    logCommerceSafely(`audit ${entry.action}`, error);
  }
}
