import "server-only";
import { CommerceError } from "../../errors";
import type {
  NormalizedCommerceEvent,
  NormalizedMembership,
  NormalizedProduct,
  NormalizedPurchase,
} from "../../types";
import type { CommerceProvider } from "../types";
import { createWhopClient } from "./client";
import { mapMembership, mapPayment, mapProduct } from "./mapper";
import {
  whopMembershipSchema,
  whopPaymentSchema,
  whopPlanSchema,
  whopProductSchema,
} from "./schemas";
import { verifyAndNormalizeWhopWebhook } from "./webhook";

/**
 * The real Whop adapter — the only module in the application that talks
 * to the Whop API. SDK responses pass through the same zod schemas as
 * webhook payloads before mapping, so a drifted API shape becomes a typed
 * "invalid-payload" instead of silent bad data.
 */
export class WhopCommerceProvider implements CommerceProvider {
  readonly id = "whop" as const;

  verifyWebhook(rawBody: string, headers: Record<string, string>): NormalizedCommerceEvent {
    return verifyAndNormalizeWhopWebhook(rawBody, headers);
  }

  async fetchProduct(providerProductId: string): Promise<NormalizedProduct | null> {
    const client = createWhopClient();
    const raw = await this.call(
      () => client.products.retrieve(providerProductId),
      "fetchProduct",
    );
    if (raw === null) return null;
    const product = whopProductSchema.safeParse(raw);
    if (!product.success) {
      throw new CommerceError("invalid-payload", "Whop product response shape unexpected");
    }
    return mapProduct(product.data, null);
  }

  /** Fetch a plan's pricing to enrich a product mapping, when configured. */
  async fetchPlanForProduct(providerPlanId: string): Promise<NormalizedProduct | null> {
    const client = createWhopClient();
    const raw = await this.call(() => client.plans.retrieve(providerPlanId), "fetchPlan");
    if (raw === null) return null;
    const plan = whopPlanSchema.safeParse(raw);
    if (!plan.success) {
      throw new CommerceError("invalid-payload", "Whop plan response shape unexpected");
    }
    const productId = plan.data.product?.id;
    if (!productId) return null;
    const productRaw = await this.call(
      () => client.products.retrieve(productId),
      "fetchProduct",
    );
    if (productRaw === null) return null;
    const product = whopProductSchema.safeParse(productRaw);
    if (!product.success) {
      throw new CommerceError("invalid-payload", "Whop product response shape unexpected");
    }
    return mapProduct(product.data, plan.data);
  }

  async fetchPayment(providerPaymentId: string): Promise<NormalizedPurchase | null> {
    const client = createWhopClient();
    const raw = await this.call(
      () => client.payments.retrieve(providerPaymentId),
      "fetchPayment",
    );
    if (raw === null) return null;
    const payment = whopPaymentSchema.safeParse(raw);
    if (!payment.success) {
      throw new CommerceError("invalid-payload", "Whop payment response shape unexpected");
    }
    return mapPayment(payment.data);
  }

  async fetchMembership(providerMembershipId: string): Promise<NormalizedMembership | null> {
    const client = createWhopClient();
    const raw = await this.call(
      () => client.memberships.retrieve(providerMembershipId),
      "fetchMembership",
    );
    if (raw === null) return null;
    const membership = whopMembershipSchema.safeParse(raw);
    if (!membership.success) {
      throw new CommerceError("invalid-payload", "Whop membership response shape unexpected");
    }
    return mapMembership(membership.data);
  }

  async listPayments(options?: { limit?: number }): Promise<NormalizedPurchase[]> {
    const client = createWhopClient();
    const limit = options?.limit ?? 50;
    const results: NormalizedPurchase[] = [];
    try {
      for await (const raw of client.payments.list({})) {
        const payment = whopPaymentSchema.safeParse(raw);
        if (payment.success) results.push(mapPayment(payment.data));
        if (results.length >= limit) break;
      }
    } catch (error) {
      throw this.asProviderError(error, "listPayments");
    }
    return results;
  }

  /**
   * Run one SDK call, translating a provider 404 into null and everything
   * else into a typed provider error that names the operation only.
   */
  private async call<T>(fn: () => Promise<T>, operation: string): Promise<T | null> {
    try {
      return await fn();
    } catch (error) {
      if (isNotFound(error)) return null;
      throw this.asProviderError(error, operation);
    }
  }

  private asProviderError(error: unknown, operation: string): CommerceError {
    if (error instanceof CommerceError) return error;
    return new CommerceError("provider-error", `Whop ${operation} failed`);
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === 404
  );
}
