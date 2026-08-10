import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Commerce server actions, the webhook route handler, and the
 * entitlement-derived AI allowance, against real PostgreSQL. The webhook
 * route runs exactly as deployed (mock provider, real signature check);
 * admin actions are exercised as admin and as a normal user.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

const RUN = `${Date.now()}_a`;
const ADMIN_ID = `clerk_admin_${RUN}`;

process.env.COMMERCE_PROVIDER = "mock";
process.env.WHOP_FOUNDER_PRODUCT_ID = "prod_founder_it";
process.env.FOUNDER_MONTHLY_AI_ALLOWANCE = "120";
process.env.ADMIN_CLERK_USER_IDS = ADMIN_ID;
process.env.AI_PROVIDER = "mock";

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

let activeClerkId: string | null = null;
let activeEmails: { address: string; verified: boolean }[] = [];

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: activeClerkId }),
  currentUser: async () =>
    activeClerkId
      ? {
          id: activeClerkId,
          emailAddresses: activeEmails.map((email) => ({
            emailAddress: email.address,
            verification: { status: email.verified ? "verified" : "unverified" },
          })),
        }
      : null,
  clerkClient: async () => ({
    users: { getUserList: async () => ({ data: [] }) },
  }),
}));

import { resetEnvCacheForTesting } from "@/lib/env";
import { mockSign } from "@/lib/commerce/providers/mock/mock-provider";
import {
  seedEntitlementDefinitions,
  grantEntitlement,
} from "@/lib/commerce/entitlement-service";
import { seedFounderProductMapping } from "@/lib/commerce/product-mapping";
import {
  adminGrantEntitlementAction,
  adminRevokeEntitlementAction,
  adminRetryEventAction,
  adminRunReconciliationAction,
  claimPurchaseAction,
  adminListRecentEvents,
} from "@/lib/actions/commerce";
import { resolveAllowanceBreakdown, resolveMonthlyLimit } from "@/lib/ai/usage-service";
import { POST as webhookPost } from "@/app/api/webhooks/whop/route";
import type { NormalizedPurchase } from "@/lib/commerce/types";

const FOUNDER_PRODUCT = "prod_founder_it";
let eventCounter = 0;

function purchaseFixture(overrides: Partial<NormalizedPurchase> = {}): NormalizedPurchase {
  return {
    providerPaymentId: `pay_${RUN}_${Math.random().toString(36).slice(2, 8)}`,
    providerCustomerId: `user_whop_${RUN}`,
    providerProductId: FOUNDER_PRODUCT,
    providerPlanId: "plan_founder",
    providerMembershipId: null,
    status: "succeeded",
    amountMinor: 4700,
    currency: "usd",
    billingType: "one_time",
    purchasedAt: new Date("2026-08-01T10:00:00Z"),
    refundedAt: null,
    customer: {
      providerCustomerId: `user_whop_${RUN}`,
      emailNormalized: `buyer_${RUN}@example.com`,
      displayName: "Buyer",
    },
    affiliate: null,
    metadata: {},
    ...overrides,
  };
}

/** POST a signed (or deliberately broken) webhook to the real route. */
async function postWebhook(body: string, signature?: string | null) {
  const headers = new Headers({ "content-type": "application/json" });
  if (signature !== null) {
    headers.set("x-mock-signature", signature ?? mockSign(body));
  }
  const request = new Request("http://127.0.0.1/api/webhooks/whop", {
    method: "POST",
    headers,
    body,
  });
  // The route reads text + headers; NextRequest-specific APIs are unused.
  return webhookPost(request as never);
}

function eventBody(type: string, data: Record<string, unknown>, id?: string) {
  eventCounter += 1;
  return JSON.stringify({ id: id ?? `evt_${RUN}_${eventCounter}`, type, data });
}

describeIfDb("commerce actions, webhook route, allowance (integration)", () => {
  beforeAll(async () => {
    resetEnvCacheForTesting();
    await seedEntitlementDefinitions();
    await seedFounderProductMapping();
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("webhook route accepts a signed event without any user session", async () => {
    activeClerkId = null; // no session — the route must not require one
    const purchase = purchaseFixture({ customer: null, providerCustomerId: null });
    const response = await postWebhook(eventBody("payment.succeeded", { purchase }));
    expect(response.status).toBe(200);
    const json = (await response.json()) as { ok: boolean; duplicate: boolean };
    expect(json.ok).toBe(true);
    expect(json.duplicate).toBe(false);
    const [row] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(row.status).toBe("succeeded");
  });

  it("webhook route rejects an invalid signature with 401 and stores nothing", async () => {
    const purchase = purchaseFixture({ customer: null, providerCustomerId: null });
    const body = eventBody("payment.succeeded", { purchase }, `evt_badsig_${RUN}`);
    const response = await postWebhook(body, "not-a-valid-signature");
    expect(response.status).toBe(401);
    const json = (await response.json()) as { ok: boolean; error: string };
    expect(json.ok).toBe(false);
    expect(json.error).toBe("Invalid signature");
    const rows = await db!
      .select()
      .from(schema.commerceEvents)
      .where(eq(schema.commerceEvents.providerEventId, `evt_badsig_${RUN}`));
    expect(rows).toHaveLength(0);
    const purchases = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(purchases).toHaveLength(0);
  });

  it("webhook route rejects a missing signature with 401", async () => {
    const response = await postWebhook(eventBody("payment.succeeded", {}), null);
    expect(response.status).toBe(401);
  });

  it("webhook route answers 400 for signed garbage", async () => {
    const garbage = "this is not json";
    const response = await postWebhook(garbage);
    expect(response.status).toBe(400);
  });

  it("webhook route returns 200 duplicate for a redelivered processed event", async () => {
    const purchase = purchaseFixture({ customer: null, providerCustomerId: null });
    const body = eventBody("payment.succeeded", { purchase }, `evt_redeliver_${RUN}`);
    const first = await postWebhook(body);
    expect(first.status).toBe(200);
    const second = await postWebhook(body);
    expect(second.status).toBe(200);
    const json = (await second.json()) as { duplicate: boolean };
    expect(json.duplicate).toBe(true);
  });

  it("webhook route ignores unknown event types with 200", async () => {
    const response = await postWebhook(eventBody("something.new", { field: 1 }));
    expect(response.status).toBe(200);
  });

  it("claim action: signed-in user with the verified purchase email claims; response never leaks", async () => {
    const email = `claimaction_${RUN}@example.com`;
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_ca_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_ca_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await postWebhook(eventBody("payment.succeeded", { purchase }));
    const [row] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));

    // Signed out: refused.
    activeClerkId = null;
    const signedOut = await claimPurchaseAction({ purchaseId: row.id });
    expect(signedOut.ok).toBe(false);

    // A different user with a different verified email: opaque failure.
    activeClerkId = `clerk_intruder_${RUN}`;
    activeEmails = [{ address: `intruder_${RUN}@example.com`, verified: true }];
    const intruder = await claimPurchaseAction({ purchaseId: row.id });
    expect(intruder.ok).toBe(false);
    if (!intruder.ok) expect(intruder.error).not.toMatch(new RegExp(email));

    // The rightful user, but the email is unverified: refused.
    activeClerkId = `clerk_claimer_${RUN}`;
    activeEmails = [{ address: email, verified: false }];
    const unverified = await claimPurchaseAction({ purchaseId: row.id });
    expect(unverified.ok).toBe(false);

    // Verified: claim succeeds and grants founder access.
    activeEmails = [{ address: email, verified: true }];
    const claimed = await claimPurchaseAction({ purchaseId: row.id });
    expect(claimed.ok).toBe(true);
    if (claimed.ok) expect(claimed.data.entitlementKey).toBe("founder_access");

    const [attached] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.id, row.id));
    expect(attached.clerkUserId).toBe(`clerk_claimer_${RUN}`);
  });

  it("admin actions refuse non-admins and record reasons + audit for admins", async () => {
    const subject = `clerk_subject_${RUN}`;

    activeClerkId = `clerk_notadmin_${RUN}`;
    activeEmails = [];
    const denied = await adminGrantEntitlementAction({
      clerkUserId: subject,
      entitlementKey: "founder_access",
      reason: "attempted grant",
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error).toMatch(/admin/i);

    const deniedRecon = await adminRunReconciliationAction({ limit: 5 });
    expect(deniedRecon.ok).toBe(false);
    await expect(adminListRecentEvents(5)).rejects.toThrow();

    activeClerkId = ADMIN_ID;
    const tooShortReason = await adminGrantEntitlementAction({
      clerkUserId: subject,
      entitlementKey: "founder_access",
      reason: "x",
    });
    expect(tooShortReason.ok).toBe(false);

    const granted = await adminGrantEntitlementAction({
      clerkUserId: subject,
      entitlementKey: "founder_access",
      reason: "customer support: verified receipt manually",
    });
    expect(granted.ok).toBe(true);
    const [entitlement] = await db!
      .select()
      .from(schema.entitlements)
      .where(
        and(
          eq(schema.entitlements.clerkUserId, subject),
          eq(schema.entitlements.entitlementKey, "founder_access"),
        ),
      );
    expect(entitlement.status).toBe("active");
    expect(entitlement.sourceType).toBe("admin");

    const revoked = await adminRevokeEntitlementAction({
      clerkUserId: subject,
      entitlementKey: "founder_access",
      reason: "customer support: refund settled outside Whop",
      mode: "revoke",
    });
    expect(revoked.ok).toBe(true);

    const audits = await db!
      .select()
      .from(schema.commerceAuditEvents)
      .where(eq(schema.commerceAuditEvents.actorId, ADMIN_ID));
    const actions = audits.map((a) => a.action);
    expect(actions).toContain("entitlement.granted");
    expect(actions).toContain("entitlement.revoked");
    expect(audits.some((a) => a.safeSummary.includes("verified receipt manually"))).toBe(true);
  });

  it("admin can retry a failed event to completion", async () => {
    // Ingest an event that fails: refund for a purchase that exists is
    // fine, so instead force failure by inserting a failed event row
    // whose payload is replayable.
    const purchase = purchaseFixture({ customer: null, providerCustomerId: null });
    const [eventRow] = await db!
      .insert(schema.commerceEvents)
      .values({
        provider: "whop",
        providerEventId: `evt_failed_${RUN}`,
        eventType: "payment.succeeded",
        apiVersion: "v1",
        resourceId: purchase.providerPaymentId,
        payloadHash: "test",
        payloadJson: {
          id: `evt_failed_${RUN}`,
          type: "payment.succeeded",
          data: {
            purchase: {
              ...purchase,
              purchasedAt: purchase.purchasedAt?.toISOString() ?? null,
            },
          },
        },
        processingStatus: "failed",
        lastErrorCode: "processing-error",
        lastErrorMessage: "TypeError",
      })
      .returning();

    activeClerkId = `clerk_notadmin2_${RUN}`;
    const denied = await adminRetryEventAction({ eventId: eventRow.id });
    expect(denied.ok).toBe(false);

    activeClerkId = ADMIN_ID;
    const retried = await adminRetryEventAction({ eventId: eventRow.id });
    expect(retried.ok).toBe(true);
    if (retried.ok) expect(retried.data.status).toBe("processed");
    const [purchaseRow] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(purchaseRow.status).toBe("succeeded");
  });

  it("AI allowance derives from entitlement configuration, additively with credits", async () => {
    const clerkId = `clerk_allow_${RUN}`;
    const [userRow] = await db!
      .insert(schema.users)
      .values({ clerkUserId: clerkId, email: `allow_${RUN}@example.com` })
      .returning();
    await db!.insert(schema.userAccess).values({ userId: userRow.id }).onConflictDoNothing();

    // 1. Default: no entitlement, no override → environment default (50).
    let breakdown = await resolveAllowanceBreakdown(userRow.id);
    expect(breakdown.baseSource).toBe("default");
    expect(breakdown.base).toBe(50);
    expect(breakdown.effectiveLimit).toBe(50);

    // 2. Founder entitlement: configured allowance (120) applies.
    await grantEntitlement({
      clerkUserId: clerkId,
      entitlementKey: "founder_access",
      sourceType: "admin",
      actorType: "admin",
      actorId: ADMIN_ID,
      reason: "allowance test",
    });
    breakdown = await resolveAllowanceBreakdown(userRow.id);
    expect(breakdown.baseSource).toBe("entitlement");
    expect(breakdown.entitlementKey).toBe("founder_access");
    expect(breakdown.base).toBe(120);
    expect(await resolveMonthlyLimit(userRow.id)).toBe(120);
    // Finite, explicitly — nothing here can express "unlimited".
    expect(Number.isFinite(breakdown.effectiveLimit)).toBe(true);

    // 3. Extra credits are additive, never a replacement.
    await db!.insert(schema.aiCreditLedger).values({
      clerkUserId: clerkId,
      sourceType: "admin",
      creditDelta: 25,
      creditUnit: "generation",
      reason: "allowance test credit",
    });
    breakdown = await resolveAllowanceBreakdown(userRow.id);
    expect(breakdown.extraCredits).toBe(25);
    expect(breakdown.effectiveLimit).toBe(145);

    // 4. Expired credits do not count.
    await db!.insert(schema.aiCreditLedger).values({
      clerkUserId: clerkId,
      sourceType: "promotion",
      creditDelta: 1000,
      creditUnit: "generation",
      reason: "expired credit",
      expiresAt: new Date(Date.now() - 1000),
    });
    breakdown = await resolveAllowanceBreakdown(userRow.id);
    expect(breakdown.effectiveLimit).toBe(145);

    // 5. A per-user override still wins over the entitlement.
    await db!
      .update(schema.userAccess)
      .set({ aiMonthlyLimit: 200 })
      .where(eq(schema.userAccess.userId, userRow.id));
    breakdown = await resolveAllowanceBreakdown(userRow.id);
    expect(breakdown.baseSource).toBe("user-override");
    expect(breakdown.base).toBe(200);
    expect(breakdown.effectiveLimit).toBe(225);
  });
});
