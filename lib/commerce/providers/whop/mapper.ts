import type {
  MembershipStatusLocal,
  NormalizedCustomer,
  NormalizedDispute,
  NormalizedMembership,
  NormalizedProduct,
  NormalizedPurchase,
  NormalizedRefund,
  PurchaseStatus,
} from "../../types";
import type {
  WhopDisputeData,
  WhopMembershipData,
  WhopPaymentData,
  WhopRefundData,
} from "./schemas";

/**
 * Pure Whop→normalized mapping. No I/O, no SDK imports — just the
 * documented semantics of Whop's objects, written down once and tested.
 *
 * Amounts: Whop reports decimal major units (47 for $47.00); local storage
 * is integer minor units. `toMinor` rounds half-up at two decimals, which
 * is exact for every currency the Founder Bundle sells in (USD).
 */

export function toMinor(amount: number | null | undefined): number {
  if (amount == null || Number.isNaN(amount)) return 0;
  return Math.round(amount * 100);
}

export function normalizeEmail(email: string | null | undefined): string | null {
  const trimmed = email?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

function customerFrom(
  user:
    | { id: string; email?: string | null; name?: string | null; username?: string | null }
    | null
    | undefined,
): NormalizedCustomer | null {
  if (!user) return null;
  return {
    providerCustomerId: user.id,
    emailNormalized: normalizeEmail(user.email),
    displayName: user.name ?? user.username ?? null,
  };
}

/**
 * Whop's payment `substatus` (FriendlyReceiptStatus) collapsed to the
 * local purchase status. The webhook event type is intentionally NOT the
 * source of truth here — a redelivered payment.succeeded for a payment
 * that has since been refunded must land as "refunded", so the payload's
 * own state wins over the event name (docs/whop-webhooks.md).
 */
export function mapPaymentStatus(data: WhopPaymentData): PurchaseStatus {
  const s = (data.substatus ?? data.status ?? "").toLowerCase();
  if (s.includes("dispute") || s.includes("resolution")) return "disputed";
  if (s === "refunded" || s === "auto_refunded") return "refunded";
  if (s === "partially_refunded") return "partially_refunded";
  if (s === "succeeded") return "succeeded";
  if (s === "failed" || s === "uncollectible" || s === "price_too_low" || s === "canceled")
    return "failed";
  if (
    s === "pending" ||
    s === "drafted" ||
    s === "incomplete" ||
    s === "past_due" ||
    s === "unresolved" ||
    s === "open"
  )
    return "pending";
  // A refunded amount covering the total is refunded even if the
  // substatus string is unrecognized.
  const refunded = data.refunded_amount ?? 0;
  const total = data.total ?? 0;
  if (refunded > 0) return refunded >= total && total > 0 ? "refunded" : "partially_refunded";
  return "pending";
}

/**
 * Whop membership statuses (nine) collapsed to the local six. "canceling"
 * and "completed" both retain access — canceling runs until period end,
 * and completed means the plan's billing schedule finished successfully
 * (the terminal state of a fully-paid membership). "drafted"/"unresolved"
 * park as unknown for reconciliation rather than being coerced.
 */
export function mapMembershipStatus(status: string | null | undefined): MembershipStatusLocal {
  switch ((status ?? "").toLowerCase()) {
    case "active":
    case "trialing":
    case "canceling":
    case "completed":
      return "active";
    case "past_due":
      return "past_due";
    case "canceled":
    case "expired":
      return "canceled";
    case "":
    case "drafted":
    case "unresolved":
      return "unknown";
    default:
      return "unknown";
  }
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function mapPayment(data: WhopPaymentData): NormalizedPurchase {
  const metadata: Record<string, string | number | boolean> = {};
  if (data.promo_code?.code) metadata.promoCode = data.promo_code.code;
  if (data.refunded_amount != null) metadata.refundedMinor = toMinor(data.refunded_amount);
  if (data.billing_reason) metadata.billingReason = data.billing_reason;
  // Attribution identifiers only: keep scalar metadata entries that look
  // like affiliate/referral markers; commissions stay Whop's accounting.
  for (const [key, value] of Object.entries(data.metadata ?? {})) {
    if (
      /affiliate|referr/i.test(key) &&
      (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    ) {
      metadata[key] = value;
    }
  }

  const affiliateEntry = Object.entries(data.metadata ?? {}).find(([key]) =>
    /affiliate/i.test(key),
  );

  return {
    providerPaymentId: data.id,
    providerCustomerId: data.user?.id ?? null,
    providerProductId: data.product?.id ?? null,
    providerPlanId: data.plan?.id ?? null,
    providerMembershipId: data.membership?.id ?? null,
    status: mapPaymentStatus(data),
    amountMinor: toMinor(data.total ?? data.subtotal),
    currency: (data.currency ?? "usd").toLowerCase(),
    billingType: data.plan?.plan_type === "renewal" ? "recurring" : "one_time",
    purchasedAt: parseDate(data.paid_at) ?? parseDate(data.created_at),
    refundedAt: parseDate(data.refunded_at),
    customer: customerFrom(data.user),
    affiliate: affiliateEntry
      ? { id: String(affiliateEntry[1]), label: affiliateEntry[0] }
      : null,
    metadata,
  };
}

export function mapMembership(data: WhopMembershipData): NormalizedMembership {
  return {
    providerMembershipId: data.id,
    providerCustomerId: data.user?.id ?? null,
    providerProductId: data.product?.id ?? null,
    providerPlanId: data.plan?.id ?? null,
    status: mapMembershipStatus(data.status),
    providerStatus: data.status ?? null,
    startsAt: parseDate(data.joined_at) ?? parseDate(data.created_at),
    endsAt: parseDate(data.renewal_period_end),
    cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
    customer: customerFrom(data.user),
    billingType: data.plan?.plan_type === "renewal" ? "recurring" : "one_time",
  };
}

export function mapRefund(data: WhopRefundData): NormalizedRefund {
  return {
    providerRefundId: data.id,
    providerPaymentId: data.payment?.id ?? null,
    amountMinor: toMinor(data.amount),
    currency: (data.currency ?? "usd").toLowerCase(),
    status: (data.status ?? "pending").toLowerCase(),
    createdAt: parseDate(data.created_at),
  };
}

/**
 * Dispute statuses: needs_response/under_review (and their warning_
 * variants) are open; won/lost/closed/warning_closed are concluded. Only
 * "won" is a seller win — "closed" without an outcome stays not-won so
 * restoration remains a reviewed decision, not an automatic one.
 */
export function mapDispute(data: WhopDisputeData): NormalizedDispute {
  const status = (data.status ?? "").toLowerCase();
  const resolved = ["won", "lost", "closed", "warning_closed"].includes(status);
  return {
    providerDisputeId: data.id,
    providerPaymentId: data.payment?.id ?? null,
    amountMinor: toMinor(data.amount),
    currency: (data.currency ?? "usd").toLowerCase(),
    status,
    resolved,
    wonBySeller: status === "won",
    createdAt: parseDate(data.created_at),
  };
}

export function mapProduct(
  product: {
    id: string;
    title?: string | null;
    description?: string | null;
    visibility?: string | null;
  },
  plan?: {
    id: string;
    plan_type?: "renewal" | "one_time" | null;
    currency?: string | null;
    renewal_price?: number | string | null;
    initial_price?: number | string | null;
  } | null,
): NormalizedProduct {
  const rawPrice = plan?.initial_price ?? plan?.renewal_price;
  const price = typeof rawPrice === "string" ? Number.parseFloat(rawPrice) : rawPrice;
  return {
    providerProductId: product.id,
    providerPlanId: plan?.id ?? null,
    name: product.title ?? product.id,
    description: product.description ?? null,
    currency: (plan?.currency ?? "usd").toLowerCase(),
    amountMinor: toMinor(price ?? null),
    billingType: plan?.plan_type === "renewal" ? "recurring" : "one_time",
    isActive: product.visibility !== "archived",
  };
}
