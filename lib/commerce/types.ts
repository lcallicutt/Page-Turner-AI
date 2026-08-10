import type { CommerceProviderId } from "@/db/schema";

/**
 * Provider-neutral commerce domain types.
 *
 * Everything outside lib/commerce/providers speaks ONLY these shapes. A
 * provider adapter's whole job is to turn its SDK's objects and webhook
 * payloads into these, so the services, processors, and UI never learn
 * provider-specific semantics. Identifiers are opaque strings here;
 * what a "product id" looks like is the adapter's business.
 */

/** The entitlement the Founder Bundle grants. */
export const FOUNDER_ACCESS = "founder_access";
/** The internal catalog key for the Founder Bundle product. */
export const FOUNDER_BUNDLE_KEY = "founder_bundle";
/** Reserved for the future recurring plan — defined, never auto-activated. */
export const CREATOR_ACCESS = "creator_access";
/** Reserved for internal/test accounts migrated by explicit script. */
export const LEGACY_ACCESS = "legacy_access";

export type PurchaseStatus =
  | "pending"
  | "succeeded"
  | "failed"
  | "refunded"
  | "partially_refunded"
  | "disputed"
  | "reversed";

export type MembershipStatusLocal =
  "active" | "inactive" | "canceled" | "past_due" | "deactivated" | "unknown";

export interface NormalizedProduct {
  providerProductId: string;
  providerPlanId: string | null;
  name: string;
  description: string | null;
  /** Lowercase ISO code, e.g. "usd". */
  currency: string;
  /** Price in minor units (cents). Display/reconciliation only. */
  amountMinor: number;
  billingType: "one_time" | "recurring";
  isActive: boolean;
}

export interface NormalizedCustomer {
  providerCustomerId: string;
  /** Lowercased, trimmed. Null when the provider withholds it. */
  emailNormalized: string | null;
  displayName: string | null;
}

export interface NormalizedPurchase {
  providerPaymentId: string;
  providerCustomerId: string | null;
  providerProductId: string | null;
  providerPlanId: string | null;
  providerMembershipId: string | null;
  status: PurchaseStatus;
  amountMinor: number;
  currency: string;
  billingType: "one_time" | "recurring";
  purchasedAt: Date | null;
  refundedAt: Date | null;
  customer: NormalizedCustomer | null;
  /**
   * Attribution identifiers only — commissions are the provider's
   * accounting, never computed locally.
   */
  affiliate: { id: string | null; label: string | null } | null;
  /** Small, known-safe extras (promo code, refunded total…). */
  metadata: Record<string, string | number | boolean>;
}

export interface NormalizedMembership {
  providerMembershipId: string;
  providerCustomerId: string | null;
  providerProductId: string | null;
  providerPlanId: string | null;
  status: MembershipStatusLocal;
  /** The provider's own status string, verbatim, for reconciliation. */
  providerStatus: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  cancelAtPeriodEnd: boolean;
  customer: NormalizedCustomer | null;
  billingType: "one_time" | "recurring";
}

export interface NormalizedRefund {
  providerRefundId: string;
  providerPaymentId: string | null;
  amountMinor: number;
  currency: string;
  /** "pending" | "succeeded" | "failed" | "canceled" | provider-specific. */
  status: string;
  createdAt: Date | null;
}

export interface NormalizedDispute {
  providerDisputeId: string;
  providerPaymentId: string | null;
  amountMinor: number;
  currency: string;
  /** Provider status verbatim, plus a resolved flag derived from it. */
  status: string;
  /** True when the provider considers the dispute concluded. */
  resolved: boolean;
  /** True when a concluded dispute ended in the seller's favor. */
  wonBySeller: boolean;
  createdAt: Date | null;
}

/** What a verified webhook delivery concerns. */
export type CommerceEventKind = "payment" | "membership" | "refund" | "dispute" | "unknown";

/**
 * A verified, parsed, normalized webhook event — the ONLY thing the
 * ingestion pipeline accepts. Producing one requires passing the
 * provider's signature verification; there is no constructor path from
 * unverified input. `redactedPayload` is what gets persisted to
 * commerce_events: the adapter strips card metadata, addresses, risk
 * signals, and anything else processing never reads.
 */
export interface NormalizedCommerceEvent {
  provider: CommerceProviderId;
  providerEventId: string;
  /** Provider-native type string, e.g. "payment.succeeded". */
  eventType: string;
  apiVersion: string | null;
  occurredAt: Date | null;
  /** The primary resource id (payment/membership/refund/dispute id). */
  resourceId: string | null;
  kind: CommerceEventKind;
  purchase?: NormalizedPurchase;
  membership?: NormalizedMembership;
  refund?: NormalizedRefund;
  dispute?: NormalizedDispute;
  redactedPayload: unknown;
}
