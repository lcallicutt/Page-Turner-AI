import { createHash } from "node:crypto";
import { CommerceError } from "../../errors";
import type {
  NormalizedCommerceEvent,
  NormalizedMembership,
  NormalizedProduct,
  NormalizedPurchase,
} from "../../types";
import type { CommerceProvider } from "../types";

/**
 * In-memory commerce provider for tests and credential-free development.
 *
 * Semantics mirror the real adapter exactly where it matters:
 * - `verifyWebhook` REQUIRES a valid signature — the mock signature is
 *   sha256(secret + "." + rawBody) in the `x-mock-signature` header, so
 *   tests exercise the reject-unsigned path for real rather than bypassing
 *   it.
 * - Fetches return null for unknown ids, like the real adapter does for
 *   provider 404s.
 *
 * Fixtures are registered per instance; nothing is global, so tests stay
 * isolated. The mock is registered under the "whop" provider id by
 * default so ingested rows look exactly like production rows.
 */

export const MOCK_WEBHOOK_SECRET = "mock-webhook-secret";

/** Revive ISO-string date fields back into Date objects after JSON. */
function reviveDates<T>(value: T | undefined, fields: string[]): T | undefined {
  if (!value || typeof value !== "object") return value;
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

export function mockSign(rawBody: string, secret: string = MOCK_WEBHOOK_SECRET): string {
  return createHash("sha256").update(`${secret}.${rawBody}`).digest("hex");
}

/** The envelope shape the mock accepts as a webhook body. */
export interface MockWebhookBody {
  id: string;
  type: string;
  api_version?: string;
  timestamp?: string;
  data: Record<string, unknown>;
}

interface MockFixtures {
  products?: NormalizedProduct[];
  payments?: NormalizedPurchase[];
  memberships?: NormalizedMembership[];
  secret?: string;
}

export class MockCommerceProvider implements CommerceProvider {
  readonly id = "whop" as const;
  private readonly products = new Map<string, NormalizedProduct>();
  private readonly payments = new Map<string, NormalizedPurchase>();
  private readonly memberships = new Map<string, NormalizedMembership>();
  private readonly secret: string;

  constructor(fixtures: MockFixtures = {}) {
    for (const p of fixtures.products ?? []) this.products.set(p.providerProductId, p);
    for (const p of fixtures.payments ?? []) this.payments.set(p.providerPaymentId, p);
    for (const m of fixtures.memberships ?? []) this.memberships.set(m.providerMembershipId, m);
    this.secret = fixtures.secret ?? MOCK_WEBHOOK_SECRET;
  }

  registerPayment(payment: NormalizedPurchase): void {
    this.payments.set(payment.providerPaymentId, payment);
  }

  registerMembership(membership: NormalizedMembership): void {
    this.memberships.set(membership.providerMembershipId, membership);
  }

  registerProduct(product: NormalizedProduct): void {
    this.products.set(product.providerProductId, product);
  }

  verifyWebhook(rawBody: string, headers: Record<string, string>): NormalizedCommerceEvent {
    const given = headers["x-mock-signature"] ?? headers["X-Mock-Signature"] ?? "";
    const expected = mockSign(rawBody, this.secret);
    if (!given || given !== expected) {
      throw new CommerceError("invalid-signature", "Webhook signature verification failed");
    }

    let parsed: MockWebhookBody;
    try {
      parsed = JSON.parse(rawBody) as MockWebhookBody;
    } catch {
      throw new CommerceError("invalid-payload", "Webhook body is not valid JSON");
    }
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.type !== "string") {
      throw new CommerceError("invalid-payload", "Webhook body is not an event envelope");
    }

    return this.normalize(parsed);
  }

  /**
   * Turn a mock envelope into a normalized event. The mock's `data` is
   * already normalized-shaped (tests build fixtures with the domain
   * types), keyed under purchase/membership/refund/dispute.
   */
  private normalize(body: MockWebhookBody): NormalizedCommerceEvent {
    const family = body.type.split(".")[0];
    const kind =
      family === "payment"
        ? ("payment" as const)
        : family === "membership"
          ? ("membership" as const)
          : family === "refund"
            ? ("refund" as const)
            : family === "dispute"
              ? ("dispute" as const)
              : ("unknown" as const);

    const data = body.data ?? {};
    // A JSON round-trip turns Date fields into ISO strings; revive them so
    // the mock hands processors the same shapes the real adapter does.
    const purchase =
      kind === "payment"
        ? reviveDates(data.purchase as NormalizedPurchase | undefined, [
            "purchasedAt",
            "refundedAt",
          ])
        : undefined;
    const membership =
      kind === "membership"
        ? reviveDates(data.membership as NormalizedMembership | undefined, [
            "startsAt",
            "endsAt",
          ])
        : undefined;
    const refund =
      kind === "refund"
        ? reviveDates(data.refund as NormalizedCommerceEvent["refund"] | undefined, [
            "createdAt",
          ])
        : undefined;
    const dispute =
      kind === "dispute"
        ? reviveDates(data.dispute as NormalizedCommerceEvent["dispute"] | undefined, [
            "createdAt",
          ])
        : undefined;

    const resourceId =
      purchase?.providerPaymentId ??
      membership?.providerMembershipId ??
      refund?.providerRefundId ??
      dispute?.providerDisputeId ??
      null;

    return {
      provider: this.id,
      providerEventId: body.id,
      eventType: body.type,
      apiVersion: body.api_version ?? "v1",
      occurredAt: body.timestamp ? new Date(body.timestamp) : null,
      resourceId,
      kind,
      purchase,
      membership,
      refund,
      dispute,
      redactedPayload: { id: body.id, type: body.type, data },
    };
  }

  async fetchProduct(providerProductId: string): Promise<NormalizedProduct | null> {
    return this.products.get(providerProductId) ?? null;
  }

  async fetchPayment(providerPaymentId: string): Promise<NormalizedPurchase | null> {
    return this.payments.get(providerPaymentId) ?? null;
  }

  async fetchMembership(providerMembershipId: string): Promise<NormalizedMembership | null> {
    return this.memberships.get(providerMembershipId) ?? null;
  }

  async listPayments(options?: { limit?: number }): Promise<NormalizedPurchase[]> {
    const all = [...this.payments.values()];
    return options?.limit ? all.slice(0, options.limit) : all;
  }
}
