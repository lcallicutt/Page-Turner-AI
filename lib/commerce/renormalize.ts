import "server-only";
import type { CommerceProviderId } from "@/db/schema";
import { mapDispute, mapMembership, mapPayment, mapRefund } from "./providers/whop/mapper";
import {
  whopDisputeSchema,
  whopMembershipSchema,
  whopPaymentSchema,
  whopRefundSchema,
} from "./providers/whop/schemas";
import type {
  NormalizedCommerceEvent,
  NormalizedDispute,
  NormalizedMembership,
  NormalizedPurchase,
  NormalizedRefund,
} from "./types";

/**
 * Rebuild a NormalizedCommerceEvent from a STORED redacted payload, for
 * the admin "retry failed event" action. The stored envelope passed
 * signature verification at ingestion; no signature exists to re-check.
 * Handles both shapes an event row can carry: the zod-parsed Whop data
 * of the real adapter, and the already-normalized shapes the mock
 * provider persists (data.purchase / data.membership / …).
 */

/** Revive ISO-string date fields on a stored normalized object. */
function revive<T>(value: T, fields: string[]): T {
  const record = value as Record<string, unknown>;
  for (const field of fields) {
    const current = record[field];
    if (typeof current === "string") {
      const date = new Date(current);
      record[field] = Number.isNaN(date.getTime()) ? null : date;
    }
  }
  return value;
}

export function renormalizeStoredEvent(
  providerId: CommerceProviderId,
  providerEventId: string,
  stored: { id?: string; type?: string; data?: unknown },
): NormalizedCommerceEvent {
  const type = stored.type ?? "unknown";
  const family = type.split(".")[0];
  const base = {
    provider: providerId,
    providerEventId,
    eventType: type,
    apiVersion: "v1" as string | null,
    occurredAt: null as Date | null,
    redactedPayload: stored,
  };

  if (family === "payment") {
    const parsed = whopPaymentSchema.safeParse(stored.data);
    if (parsed.success) {
      const purchase = mapPayment(parsed.data);
      return { ...base, kind: "payment", resourceId: purchase.providerPaymentId, purchase };
    }
    const data = stored.data as { purchase?: NormalizedPurchase } | null;
    if (data?.purchase) {
      return {
        ...base,
        kind: "payment",
        resourceId: data.purchase.providerPaymentId,
        purchase: revive(data.purchase, ["purchasedAt", "refundedAt"]),
      };
    }
  }
  if (family === "membership") {
    const parsed = whopMembershipSchema.safeParse(stored.data);
    if (parsed.success) {
      const membership = mapMembership(parsed.data);
      return {
        ...base,
        kind: "membership",
        resourceId: membership.providerMembershipId,
        membership,
      };
    }
    const data = stored.data as { membership?: NormalizedMembership } | null;
    if (data?.membership) {
      return {
        ...base,
        kind: "membership",
        resourceId: data.membership.providerMembershipId,
        membership: revive(data.membership, ["startsAt", "endsAt"]),
      };
    }
  }
  if (family === "refund") {
    const parsed = whopRefundSchema.safeParse(stored.data);
    if (parsed.success) {
      const refund = mapRefund(parsed.data);
      return { ...base, kind: "refund", resourceId: refund.providerRefundId, refund };
    }
    const data = stored.data as { refund?: NormalizedRefund } | null;
    if (data?.refund) {
      return {
        ...base,
        kind: "refund",
        resourceId: data.refund.providerRefundId,
        refund: revive(data.refund, ["createdAt"]),
      };
    }
  }
  if (family === "dispute") {
    const parsed = whopDisputeSchema.safeParse(stored.data);
    if (parsed.success) {
      const dispute = mapDispute(parsed.data);
      return { ...base, kind: "dispute", resourceId: dispute.providerDisputeId, dispute };
    }
    const data = stored.data as { dispute?: NormalizedDispute } | null;
    if (data?.dispute) {
      return {
        ...base,
        kind: "dispute",
        resourceId: data.dispute.providerDisputeId,
        dispute: revive(data.dispute, ["createdAt"]),
      };
    }
  }
  return { ...base, kind: "unknown", resourceId: null };
}
