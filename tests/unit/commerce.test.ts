import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

// Clerk is imported by admin.ts; no test here touches a real session.
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: null }),
  clerkClient: async () => ({ users: { getUserList: async () => ({ data: [] }) } }),
  currentUser: async () => null,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import {
  mapDispute,
  mapMembershipStatus,
  mapPayment,
  mapPaymentStatus,
  mapProduct,
  mapRefund,
  normalizeEmail,
  toMinor,
} from "@/lib/commerce/providers/whop/mapper";
import { whopMembershipSchema, whopPaymentSchema } from "@/lib/commerce/providers/whop/schemas";
import { MockCommerceProvider, mockSign } from "@/lib/commerce/providers/mock/mock-provider";
import { CommerceError } from "@/lib/commerce/errors";
import { getCommerceEnv, resetEnvCacheForTesting } from "@/lib/env";
import { isAdminClerkUserId } from "@/lib/commerce/admin";
import {
  createWhopWebhookVerifier,
  isWhopApiConfigured,
  whopBaseUrl,
} from "@/lib/commerce/providers/whop/client";
import { verifyAndNormalizeWhopWebhook } from "@/lib/commerce/providers/whop/webhook";
import { renormalizeStoredEvent } from "@/lib/commerce/renormalize";
import type { NormalizedPurchase } from "@/lib/commerce/types";

/** Minimal valid Whop payment payload for mapper tests. */
function paymentData(overrides: Record<string, unknown> = {}) {
  return whopPaymentSchema.parse({
    id: "pay_123",
    substatus: "succeeded",
    currency: "usd",
    total: 47,
    paid_at: "2026-08-01T10:00:00Z",
    user: { id: "user_abc", email: "Buyer@Example.com ", name: "Buyer" },
    product: { id: "prod_founder", title: "Founder Bundle" },
    plan: { id: "plan_1", plan_type: "one_time" },
    membership: { id: "mem_1", status: "completed" },
    ...overrides,
  });
}

describe("whop mapper", () => {
  it("converts decimal major units to integer minor units", () => {
    expect(toMinor(47)).toBe(4700);
    expect(toMinor(10.43)).toBe(1043);
    expect(toMinor(0)).toBe(0);
    expect(toMinor(null)).toBe(0);
    expect(toMinor(undefined)).toBe(0);
  });

  it("normalizes emails to trimmed lowercase, null when empty", () => {
    expect(normalizeEmail(" Buyer@Example.COM ")).toBe("buyer@example.com");
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });

  it("maps payment statuses from the payload, not the event name", () => {
    expect(mapPaymentStatus(paymentData({ substatus: "succeeded" }))).toBe("succeeded");
    expect(mapPaymentStatus(paymentData({ substatus: "refunded" }))).toBe("refunded");
    expect(mapPaymentStatus(paymentData({ substatus: "auto_refunded" }))).toBe("refunded");
    expect(mapPaymentStatus(paymentData({ substatus: "partially_refunded" }))).toBe(
      "partially_refunded",
    );
    expect(mapPaymentStatus(paymentData({ substatus: "dispute_under_review" }))).toBe(
      "disputed",
    );
    expect(mapPaymentStatus(paymentData({ substatus: "failed" }))).toBe("failed");
    expect(mapPaymentStatus(paymentData({ substatus: "pending" }))).toBe("pending");
    // Unrecognized status with refund coverage falls back to refund math.
    expect(
      mapPaymentStatus(paymentData({ substatus: "mystery", refunded_amount: 47, total: 47 })),
    ).toBe("refunded");
    expect(
      mapPaymentStatus(paymentData({ substatus: "mystery", refunded_amount: 10, total: 47 })),
    ).toBe("partially_refunded");
  });

  it("collapses Whop's nine membership statuses to the local six", () => {
    expect(mapMembershipStatus("active")).toBe("active");
    expect(mapMembershipStatus("trialing")).toBe("active");
    expect(mapMembershipStatus("canceling")).toBe("active");
    expect(mapMembershipStatus("completed")).toBe("active");
    expect(mapMembershipStatus("past_due")).toBe("past_due");
    expect(mapMembershipStatus("canceled")).toBe("canceled");
    expect(mapMembershipStatus("expired")).toBe("canceled");
    expect(mapMembershipStatus("drafted")).toBe("unknown");
    expect(mapMembershipStatus("unresolved")).toBe("unknown");
    expect(mapMembershipStatus(null)).toBe("unknown");
    expect(mapMembershipStatus("something_new")).toBe("unknown");
  });

  it("maps a payment with normalized customer and one_time billing", () => {
    const purchase = mapPayment(paymentData());
    expect(purchase.providerPaymentId).toBe("pay_123");
    expect(purchase.amountMinor).toBe(4700);
    expect(purchase.billingType).toBe("one_time");
    expect(purchase.customer?.emailNormalized).toBe("buyer@example.com");
    expect(purchase.providerProductId).toBe("prod_founder");
    expect(purchase.providerMembershipId).toBe("mem_1");
  });

  it("marks renewal plans as recurring", () => {
    const purchase = mapPayment(paymentData({ plan: { id: "plan_2", plan_type: "renewal" } }));
    expect(purchase.billingType).toBe("recurring");
  });

  it("keeps only affiliate-looking scalar metadata as attribution", () => {
    const purchase = mapPayment(
      paymentData({
        metadata: {
          affiliate_username: "partner1",
          referral_code: "REF9",
          card_fingerprint: "SENSITIVE",
          nested: { deep: true },
        },
      }),
    );
    expect(purchase.metadata.affiliate_username).toBe("partner1");
    expect(purchase.metadata.referral_code).toBe("REF9");
    expect(purchase.metadata.card_fingerprint).toBeUndefined();
    expect(purchase.affiliate?.label).toBe("affiliate_username");
  });

  it("maps refunds and disputes with amounts in minor units", () => {
    const refund = mapRefund({
      id: "ref_1",
      amount: 47,
      currency: "usd",
      status: "succeeded",
      created_at: "2026-08-02T00:00:00Z",
      payment: { id: "pay_123" },
    });
    expect(refund.amountMinor).toBe(4700);
    expect(refund.providerPaymentId).toBe("pay_123");

    const open = mapDispute({
      id: "dis_1",
      amount: 47,
      currency: "usd",
      status: "needs_response",
      created_at: null,
      payment: { id: "pay_123" },
    });
    expect(open.resolved).toBe(false);
    const won = mapDispute({
      id: "dis_1",
      amount: 47,
      currency: "usd",
      status: "won",
      created_at: null,
      payment: { id: "pay_123" },
    });
    expect(won.resolved).toBe(true);
    expect(won.wonBySeller).toBe(true);
    const closed = mapDispute({
      id: "dis_1",
      amount: 47,
      currency: "usd",
      status: "closed",
      created_at: null,
      payment: { id: "pay_123" },
    });
    expect(closed.resolved).toBe(true);
    expect(closed.wonBySeller).toBe(false);
  });

  it("maps products with string plan prices", () => {
    const product = mapProduct(
      { id: "prod_1", title: "Founder", visibility: "visible" },
      { id: "plan_1", plan_type: "one_time", currency: "usd", initial_price: "47.00" },
    );
    expect(product.amountMinor).toBe(4700);
    expect(product.billingType).toBe("one_time");
  });
});

describe("whop payload redaction via schema parsing", () => {
  it("strips card, address, and risk fields the processors never read", () => {
    const parsed = whopPaymentSchema.parse({
      id: "pay_9",
      substatus: "succeeded",
      total: 47,
      currency: "usd",
      card_brand: "visa",
      card_last4: "4242",
      billing_address: { line1: "123 Private St", city: "Nowhere" },
      risk_score: 12,
      risk_signals: { velocity: "high" },
      user: { id: "user_1", email: "a@b.co" },
    });
    const keys = Object.keys(parsed);
    expect(keys).not.toContain("card_brand");
    expect(keys).not.toContain("card_last4");
    expect(keys).not.toContain("billing_address");
    expect(keys).not.toContain("risk_score");
    expect(keys).not.toContain("risk_signals");
    expect(parsed.id).toBe("pay_9");
  });

  it("strips license keys and manage urls from memberships", () => {
    const parsed = whopMembershipSchema.parse({
      id: "mem_9",
      status: "active",
      license_key: "SECRET-KEY",
      manage_url: "https://whop.com/private",
      user: { id: "user_1" },
    });
    const keys = Object.keys(parsed);
    expect(keys).not.toContain("license_key");
    expect(keys).not.toContain("manage_url");
  });
});

describe("mock provider webhook verification", () => {
  const provider = new MockCommerceProvider();
  const body = JSON.stringify({
    id: "evt_1",
    type: "payment.succeeded",
    data: { purchase: { providerPaymentId: "pay_1" } },
  });

  it("accepts a correctly signed body", () => {
    const event = provider.verifyWebhook(body, { "x-mock-signature": mockSign(body) });
    expect(event.providerEventId).toBe("evt_1");
    expect(event.kind).toBe("payment");
  });

  it("rejects a missing signature", () => {
    expect(() => provider.verifyWebhook(body, {})).toThrowError(CommerceError);
  });

  it("rejects a tampered body", () => {
    const tampered = body.replace("pay_1", "pay_2");
    expect(() =>
      provider.verifyWebhook(tampered, { "x-mock-signature": mockSign(body) }),
    ).toThrow(/signature/i);
  });

  it("rejects a wrong-secret signature", () => {
    expect(() =>
      provider.verifyWebhook(body, { "x-mock-signature": mockSign(body, "other-secret") }),
    ).toThrow(/signature/i);
  });

  it("returns null for unknown resources like a provider 404", async () => {
    expect(await provider.fetchPayment("pay_missing")).toBeNull();
    expect(await provider.fetchProduct("prod_missing")).toBeNull();
    expect(await provider.fetchMembership("mem_missing")).toBeNull();
  });
});

describe("commerce environment", () => {
  beforeEach(() => {
    resetEnvCacheForTesting();
    delete process.env.COMMERCE_PROVIDER;
    delete process.env.WHOP_ENVIRONMENT;
    delete process.env.WHOP_API_KEY;
    delete process.env.WHOP_BASE_URL;
    delete process.env.FOUNDER_MONTHLY_AI_ALLOWANCE;
    delete process.env.COMMERCE_GATING;
    delete process.env.ADMIN_CLERK_USER_IDS;
  });

  it("defaults: whop provider, sandbox environment, gating off", () => {
    const env = getCommerceEnv();
    expect(env.COMMERCE_PROVIDER).toBe("whop");
    expect(env.WHOP_ENVIRONMENT).toBe("sandbox");
    expect(env.COMMERCE_GATING).toBe("off");
    expect(env.FOUNDER_MONTHLY_AI_ALLOWANCE).toBeUndefined();
  });

  it("parses the founder allowance as a non-negative integer", () => {
    process.env.FOUNDER_MONTHLY_AI_ALLOWANCE = "120";
    expect(getCommerceEnv().FOUNDER_MONTHLY_AI_ALLOWANCE).toBe(120);
    resetEnvCacheForTesting();
    process.env.FOUNDER_MONTHLY_AI_ALLOWANCE = "-5";
    expect(() => getCommerceEnv()).toThrow(/commerce environment/i);
  });

  it("selects the sandbox base URL by default and production on demand", () => {
    expect(whopBaseUrl()).toBe("https://sandbox.whop.com/api/v1");
    resetEnvCacheForTesting();
    process.env.WHOP_ENVIRONMENT = "production";
    expect(whopBaseUrl()).toBe("https://api.whop.com/api/v1");
    resetEnvCacheForTesting();
    process.env.WHOP_BASE_URL = "https://example.test/api/v1";
    expect(whopBaseUrl()).toBe("https://example.test/api/v1");
  });

  it("reports missing API configuration instead of crashing", async () => {
    expect(isWhopApiConfigured()).toBe(false);
    const { createWhopClient } = await import("@/lib/commerce/providers/whop/client");
    expect(() => createWhopClient()).toThrowError(CommerceError);
    try {
      createWhopClient();
    } catch (error) {
      expect((error as CommerceError).code).toBe("not-configured");
    }
  });

  it("admin ids parse from a comma-separated list; empty means no admins", () => {
    expect(isAdminClerkUserId("user_a")).toBe(false);
    resetEnvCacheForTesting();
    process.env.ADMIN_CLERK_USER_IDS = "user_a, user_b";
    expect(isAdminClerkUserId("user_a")).toBe(true);
    expect(isAdminClerkUserId("user_b")).toBe(true);
    expect(isAdminClerkUserId("user_c")).toBe(false);
    expect(isAdminClerkUserId(null)).toBe(false);
  });
});

describe("whop webhook signature verification (Standard Webhooks)", () => {
  const secretBytes = Buffer.from("super-secret-signing-key-32bytes!");
  const secret = `whsec_${secretBytes.toString("base64")}`;

  function sign(id: string, timestamp: string, body: string): string {
    const signedContent = `${id}.${timestamp}.${body}`;
    const signature = createHmac("sha256", secretBytes).update(signedContent).digest("base64");
    return `v1,${signature}`;
  }

  beforeEach(() => {
    resetEnvCacheForTesting();
    process.env.WHOP_WEBHOOK_SECRET = secret;
    delete process.env.WHOP_API_KEY;
  });

  it("verifier can be constructed with only the webhook secret", () => {
    expect(() => createWhopWebhookVerifier()).not.toThrow();
  });

  it("accepts a correctly signed envelope and normalizes it", () => {
    const body = JSON.stringify({
      id: "evt_wh_1",
      type: "payment.succeeded",
      api_version: "v1",
      timestamp: "2026-08-01T10:00:00Z",
      data: {
        id: "pay_1",
        substatus: "succeeded",
        total: 47,
        currency: "usd",
        user: { id: "user_1", email: "buyer@example.com" },
        product: { id: "prod_f" },
        plan: { id: "plan_1", plan_type: "one_time" },
      },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const headers = {
      "webhook-id": "evt_wh_1",
      "webhook-timestamp": timestamp,
      "webhook-signature": sign("evt_wh_1", timestamp, body),
    };
    const event = verifyAndNormalizeWhopWebhook(body, headers);
    expect(event.eventType).toBe("payment.succeeded");
    expect(event.purchase?.providerPaymentId).toBe("pay_1");
    expect(event.purchase?.amountMinor).toBe(4700);
    // The persisted payload is the REDACTED parse, not the raw body.
    const persisted = event.redactedPayload as { data: Record<string, unknown> };
    expect(Object.keys(persisted.data)).not.toContain("card_brand");
  });

  it("rejects a tampered body", () => {
    const body = JSON.stringify({
      id: "evt_wh_2",
      type: "payment.succeeded",
      data: { id: "pay_1" },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const headers = {
      "webhook-id": "evt_wh_2",
      "webhook-timestamp": timestamp,
      "webhook-signature": sign("evt_wh_2", timestamp, body),
    };
    const tampered = body.replace("pay_1", "pay_9");
    expect(() => verifyAndNormalizeWhopWebhook(tampered, headers)).toThrow(/signature/i);
  });

  it("rejects missing signature headers", () => {
    const body = JSON.stringify({ id: "evt_wh_3", type: "payment.succeeded", data: {} });
    expect(() => verifyAndNormalizeWhopWebhook(body, {})).toThrow(/signature/i);
  });

  it("normalizes unknown event types to kind unknown with no payload data", () => {
    const body = JSON.stringify({
      id: "evt_wh_4",
      type: "course.lesson.completed",
      data: { anything: "at all" },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const headers = {
      "webhook-id": "evt_wh_4",
      "webhook-timestamp": timestamp,
      "webhook-signature": sign("evt_wh_4", timestamp, body),
    };
    const event = verifyAndNormalizeWhopWebhook(body, headers);
    expect(event.kind).toBe("unknown");
    expect(event.resourceId).toBeNull();
    expect(event.redactedPayload).toEqual({ id: "evt_wh_4", type: "course.lesson.completed" });
  });
});

describe("stored-event renormalization for admin retry", () => {
  it("rebuilds a whop-shaped payment event", () => {
    const stored = {
      id: "evt_1",
      type: "payment.succeeded",
      data: {
        id: "pay_1",
        substatus: "succeeded",
        total: 47,
        currency: "usd",
        product: { id: "prod_f" },
      },
    };
    const event = renormalizeStoredEvent("whop", "evt_1", stored);
    expect(event.kind).toBe("payment");
    expect(event.purchase?.providerPaymentId).toBe("pay_1");
  });

  it("rebuilds a mock-shaped (already normalized) payment event", () => {
    const purchase: NormalizedPurchase = {
      providerPaymentId: "pay_2",
      providerCustomerId: "user_1",
      providerProductId: "prod_f",
      providerPlanId: null,
      providerMembershipId: null,
      status: "succeeded",
      amountMinor: 4700,
      currency: "usd",
      billingType: "one_time",
      purchasedAt: null,
      refundedAt: null,
      customer: null,
      affiliate: null,
      metadata: {},
    };
    const event = renormalizeStoredEvent("whop", "evt_2", {
      id: "evt_2",
      type: "payment.succeeded",
      data: { purchase },
    });
    expect(event.kind).toBe("payment");
    expect(event.purchase?.providerPaymentId).toBe("pay_2");
  });

  it("returns kind unknown for unrecognized families", () => {
    const event = renormalizeStoredEvent("whop", "evt_3", {
      id: "evt_3",
      type: "mystery.thing",
      data: {},
    });
    expect(event.kind).toBe("unknown");
  });
});
