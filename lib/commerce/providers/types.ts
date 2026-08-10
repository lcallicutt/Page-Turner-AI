import type { CommerceProviderId } from "@/db/schema";
import type {
  NormalizedCommerceEvent,
  NormalizedMembership,
  NormalizedProduct,
  NormalizedPurchase,
} from "../types";

/**
 * The contract every commerce provider adapter implements. Nothing outside
 * lib/commerce/providers may import a provider SDK; the rest of the
 * application programs against this interface and the normalized types.
 *
 * Fetch methods return null for "does not exist" and throw CommerceError
 * ("provider-error" / "not-configured") for operational failures — the
 * distinction matters to reconciliation, which treats null as a finding
 * and a throw as a run error.
 */
export interface CommerceProvider {
  readonly id: CommerceProviderId;

  /**
   * Verify a webhook delivery's signature against the RAW body and parse
   * it into a normalized event. Throws CommerceError("invalid-signature")
   * on any verification failure and CommerceError("invalid-payload") when
   * a verified body is not a recognizable event envelope. This is the only
   * path that produces a NormalizedCommerceEvent from the outside world.
   */
  verifyWebhook(rawBody: string, headers: Record<string, string>): NormalizedCommerceEvent;

  fetchProduct(providerProductId: string): Promise<NormalizedProduct | null>;
  fetchPayment(providerPaymentId: string): Promise<NormalizedPurchase | null>;
  fetchMembership(providerMembershipId: string): Promise<NormalizedMembership | null>;

  /** Recent payments for reconciliation, newest first. */
  listPayments(options?: { limit?: number }): Promise<NormalizedPurchase[]>;
}
