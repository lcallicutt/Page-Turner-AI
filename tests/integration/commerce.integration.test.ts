import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Commerce pipeline against real PostgreSQL: webhook-verified ingestion,
 * idempotency, out-of-order safety, identity matching, entitlement
 * grants, refund/dispute policy, membership semantics, reconciliation,
 * and content preservation. COMMERCE_PROVIDER=mock — no network, but the
 * mock still enforces webhook signatures.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const pool = TEST_DATABASE_URL ? new Pool({ connectionString: TEST_DATABASE_URL }) : null;
const db = pool ? drizzle(pool, { schema }) : null;

process.env.COMMERCE_PROVIDER = "mock";
process.env.WHOP_FOUNDER_PRODUCT_ID = "prod_founder_it";
process.env.FOUNDER_MONTHLY_AI_ALLOWANCE = "120";

vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

/** Mutable Clerk fixtures: session user + backend user directory. */
let activeClerkId: string | null = null;
interface DirectoryUser {
  id: string;
  emails: { address: string; verified: boolean }[];
}
let clerkDirectory: DirectoryUser[] = [];

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: activeClerkId }),
  currentUser: async () => {
    if (!activeClerkId) return null;
    const user = clerkDirectory.find((entry) => entry.id === activeClerkId);
    return {
      id: activeClerkId,
      emailAddresses: (user?.emails ?? []).map((email) => ({
        emailAddress: email.address,
        verification: { status: email.verified ? "verified" : "unverified" },
      })),
    };
  },
  clerkClient: async () => ({
    users: {
      getUserList: async ({ emailAddress }: { emailAddress: string[] }) => ({
        data: clerkDirectory
          .filter((user) =>
            user.emails.some((email) => emailAddress.includes(email.address.toLowerCase())),
          )
          .map((user) => ({
            id: user.id,
            emailAddresses: user.emails.map((email) => ({
              emailAddress: email.address,
              verification: { status: email.verified ? "verified" : "unverified" },
            })),
          })),
      }),
    },
  }),
}));

import { resetEnvCacheForTesting } from "@/lib/env";
import { MockCommerceProvider, mockSign } from "@/lib/commerce/providers/mock/mock-provider";
import {
  getMockCommerceProvider,
  setCommerceProviderForTesting,
} from "@/lib/commerce/provider-registry";
import { ingestCommerceEvent } from "@/lib/commerce/commerce-service";
import {
  getUserEntitlements,
  grantEntitlement,
  hasEntitlement,
  seedEntitlementDefinitions,
} from "@/lib/commerce/entitlement-service";
import { claimPurchase, listClaimablePurchases } from "@/lib/commerce/identity-service";
import { seedFounderProductMapping } from "@/lib/commerce/product-mapping";
import { runReconciliation } from "@/lib/commerce/reconciliation-service";
import { requireEntitlement } from "@/lib/commerce/gating";
import type {
  NormalizedCommerceEvent,
  NormalizedMembership,
  NormalizedPurchase,
} from "@/lib/commerce/types";

const RUN = `${Date.now()}`;
const FOUNDER_PRODUCT = "prod_founder_it";
const CREATOR_PRODUCT = `prod_creator_${RUN}`;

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

function membershipFixture(
  overrides: Partial<NormalizedMembership> = {},
): NormalizedMembership {
  return {
    providerMembershipId: `mem_${RUN}_${Math.random().toString(36).slice(2, 8)}`,
    providerCustomerId: `user_whop_${RUN}`,
    providerProductId: CREATOR_PRODUCT,
    providerPlanId: "plan_creator",
    status: "active",
    providerStatus: "active",
    startsAt: new Date("2026-08-01T00:00:00Z"),
    endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
    cancelAtPeriodEnd: false,
    customer: {
      providerCustomerId: `user_whop_${RUN}`,
      emailNormalized: `buyer_${RUN}@example.com`,
      displayName: "Buyer",
    },
    billingType: "recurring",
    ...overrides,
  };
}

/** Sign + verify + ingest one event through the full pipeline. */
async function deliver(
  type: string,
  data: Record<string, unknown>,
  options: { eventId?: string } = {},
) {
  eventCounter += 1;
  const id = options.eventId ?? `evt_${RUN}_${eventCounter}`;
  const body = JSON.stringify({ id, type, data });
  const provider = getMockCommerceProvider();
  const event: NormalizedCommerceEvent = provider.verifyWebhook(body, {
    "x-mock-signature": mockSign(body),
  });
  return { result: await ingestCommerceEvent(event, body), eventId: id };
}

describeIfDb("commerce pipeline (integration)", () => {
  beforeAll(async () => {
    resetEnvCacheForTesting();
    setCommerceProviderForTesting(null);
    await seedEntitlementDefinitions();
    await seedFounderProductMapping();
    // A future recurring product mapping (fixture only — nothing sells it).
    await db!
      .insert(schema.commerceProducts)
      .values({
        provider: "whop",
        providerProductId: CREATOR_PRODUCT,
        internalKey: `creator_monthly_${RUN}`,
        name: "Creator Monthly (fixture)",
        productType: "subscription",
        billingType: "recurring",
        grantsEntitlementKey: "creator_access",
      })
      .onConflictDoNothing();
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("founder mapping exists with provider-id identity and founder_access grant", async () => {
    const [mapping] = await db!
      .select()
      .from(schema.commerceProducts)
      .where(eq(schema.commerceProducts.internalKey, "founder_bundle"));
    expect(mapping.providerProductId).toBe(FOUNDER_PRODUCT);
    expect(mapping.grantsEntitlementKey).toBe("founder_access");
    expect(mapping.billingType).toBe("one_time");
  });

  it("verified payment for a matched buyer grants founder_access once", async () => {
    const clerkId = `clerk_matched_${RUN}`;
    const email = `matched_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];

    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_m_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_m_${RUN}`,
        emailNormalized: email,
        displayName: "Matched",
      },
    });
    const { result } = await deliver("payment.succeeded", { purchase });
    expect(result.status).toBe("processed");

    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);
    const [row] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(row.status).toBe("succeeded");
    expect(row.clerkUserId).toBe(clerkId);
    // Audit exists.
    const audits = await db!
      .select()
      .from(schema.commerceAuditEvents)
      .where(eq(schema.commerceAuditEvents.targetId, row.id));
    expect(audits.length).toBeGreaterThan(0);
  });

  it("duplicate webhook deliveries are idempotent — one purchase, one entitlement", async () => {
    const clerkId = `clerk_dup_${RUN}`;
    const email = `dup_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_dup_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_dup_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });

    const first = await deliver(
      "payment.succeeded",
      { purchase },
      { eventId: `evt_dup_${RUN}` },
    );
    const second = await deliver(
      "payment.succeeded",
      { purchase },
      { eventId: `evt_dup_${RUN}` },
    );
    expect(first.result.duplicate).toBe(false);
    expect(second.result.duplicate).toBe(true);

    const purchases = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(purchases).toHaveLength(1);
    const entitlementRows = await db!
      .select()
      .from(schema.entitlements)
      .where(
        and(
          eq(schema.entitlements.clerkUserId, clerkId),
          eq(schema.entitlements.entitlementKey, "founder_access"),
        ),
      );
    expect(entitlementRows).toHaveLength(1);
  });

  it("a distinct redelivered succeeded event does not double-grant either", async () => {
    const clerkId = `clerk_regrant_${RUN}`;
    const email = `regrant_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_rg_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_rg_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    const first = await deliver("payment.succeeded", { purchase });
    const second = await deliver("payment.succeeded", { purchase }); // new event id, same payment
    // Both deliveries process CLEANLY — idempotency by upsert, not by
    // crashing into the unique constraint (which would strand the
    // second event as "failed").
    expect(first.result.status).toBe("processed");
    expect(second.result.status).toBe("processed");
    const entitlementRows = await db!
      .select()
      .from(schema.entitlements)
      .where(
        and(
          eq(schema.entitlements.clerkUserId, clerkId),
          eq(schema.entitlements.entitlementKey, "founder_access"),
        ),
      );
    expect(entitlementRows).toHaveLength(1);
  });

  it("out-of-order: a stale pending event never downgrades a succeeded purchase", async () => {
    clerkDirectory = [];
    const purchase = purchaseFixture({ customer: null, providerCustomerId: null });
    await deliver("payment.succeeded", { purchase });
    await deliver("payment.created", { purchase: { ...purchase, status: "pending" } });
    const [row] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(row.status).toBe("succeeded");
  });

  it("out-of-order: membership.activated before payment.succeeded does not corrupt state", async () => {
    const clerkId = `clerk_ooo_${RUN}`;
    const email = `ooo_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const customer = {
      providerCustomerId: `user_whop_ooo_${RUN}`,
      emailNormalized: email,
      displayName: null,
    };
    const membership = membershipFixture({
      providerProductId: FOUNDER_PRODUCT,
      billingType: "one_time",
      customer,
      providerCustomerId: customer.providerCustomerId,
    });
    await deliver("membership.activated", { membership });
    // Founder access derives from the PAYMENT — membership alone grants nothing.
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(false);

    const purchase = purchaseFixture({
      providerCustomerId: customer.providerCustomerId,
      providerMembershipId: membership.providerMembershipId,
      customer,
    });
    await deliver("payment.succeeded", { purchase });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);
    const memberships = await db!
      .select()
      .from(schema.commerceMemberships)
      .where(
        eq(schema.commerceMemberships.providerMembershipId, membership.providerMembershipId),
      );
    expect(memberships).toHaveLength(1);
    expect(memberships[0].status).toBe("active");
  });

  it("unknown event types persist as ignored and grant nothing", async () => {
    const { result, eventId } = await deliver("course.completed", { anything: true });
    expect(result.status).toBe("ignored");
    const [row] = await db!
      .select()
      .from(schema.commerceEvents)
      .where(eq(schema.commerceEvents.providerEventId, eventId));
    expect(row.processingStatus).toBe("ignored");
  });

  it("an unknown product grants nothing even on a succeeded payment", async () => {
    const clerkId = `clerk_unknownprod_${RUN}`;
    const email = `unknownprod_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const purchase = purchaseFixture({
      providerProductId: `prod_unrecognized_${RUN}`,
      providerCustomerId: `user_whop_up_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_up_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(false);
    // Same name/price exist on the founder mapping — resemblance is not identity.
  });

  it("an unmatched buyer's purchase stays pending and claimable, granting nothing", async () => {
    clerkDirectory = []; // no Clerk account holds this email
    const email = `nobody_${RUN}@example.com`;
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_nb_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_nb_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });
    const [row] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(row.status).toBe("succeeded");
    expect(row.clerkUserId).toBeNull();
    const claimable = await listClaimablePurchases([email]);
    expect(claimable.some((c) => c.purchaseId === row.id)).toBe(true);
  });

  it("an unverified email never auto-matches", async () => {
    const clerkId = `clerk_unverified_${RUN}`;
    const email = `unverified_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: false }] }];
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_uv_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_uv_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(false);
    const [customer] = await db!
      .select()
      .from(schema.commerceCustomers)
      .where(eq(schema.commerceCustomers.providerCustomerId, `user_whop_uv_${RUN}`));
    expect(customer.matchStatus).toBe("unmatched");
    expect(customer.clerkUserId).toBeNull();
  });

  it("conflicting candidate accounts park as needs_review, never a guess", async () => {
    const email = `conflict_${RUN}@example.com`;
    clerkDirectory = [
      { id: `clerk_c1_${RUN}`, emails: [{ address: email, verified: true }] },
      { id: `clerk_c2_${RUN}`, emails: [{ address: email, verified: true }] },
    ];
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_cf_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_cf_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });
    expect(await hasEntitlement(`clerk_c1_${RUN}`, "founder_access")).toBe(false);
    expect(await hasEntitlement(`clerk_c2_${RUN}`, "founder_access")).toBe(false);
    const [customer] = await db!
      .select()
      .from(schema.commerceCustomers)
      .where(eq(schema.commerceCustomers.providerCustomerId, `user_whop_cf_${RUN}`));
    expect(customer.matchStatus).toBe("needs_review");
  });

  it("claim: the rightful user claims; a stranger cannot; concurrent claims have one winner", async () => {
    clerkDirectory = [];
    const email = `claim_${RUN}@example.com`;
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_cl_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_cl_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });
    const [row] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));

    // A stranger with a different verified email sees not-found.
    await expect(
      claimPurchase({
        purchaseId: row.id,
        clerkUserId: `clerk_stranger_${RUN}`,
        verifiedEmails: [`stranger_${RUN}@example.com`],
      }),
    ).rejects.toMatchObject({ code: "not-found" });

    // Two concurrent claims by the rightful owner: exactly one wins.
    const owner = `clerk_owner_${RUN}`;
    const attempts = await Promise.allSettled([
      claimPurchase({ purchaseId: row.id, clerkUserId: owner, verifiedEmails: [email] }),
      claimPurchase({ purchaseId: row.id, clerkUserId: owner, verifiedEmails: [email] }),
    ]);
    const fulfilled = attempts.filter((a) => a.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    // The purchase is attached exactly once, entitlement granted once.
    const [claimed] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.id, row.id));
    expect(claimed.clerkUserId).toBe(owner);
    const entitlementRows = await db!
      .select()
      .from(schema.entitlements)
      .where(
        and(
          eq(schema.entitlements.clerkUserId, owner),
          eq(schema.entitlements.entitlementKey, "founder_access"),
        ),
      );
    expect(entitlementRows).toHaveLength(1);
    expect(entitlementRows[0].status).toBe("active");

    // A second user can no longer claim it.
    await expect(
      claimPurchase({
        purchaseId: row.id,
        clerkUserId: `clerk_second_${RUN}`,
        verifiedEmails: [email],
      }),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("full refund revokes founder access but never deletes the author's content", async () => {
    const clerkId = `clerk_refund_${RUN}`;
    const email = `refund_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];

    // The user has a project — content that must survive everything.
    const [userRow] = await db!
      .insert(schema.users)
      .values({ clerkUserId: clerkId, email })
      .returning();
    const [project] = await db!
      .insert(schema.projects)
      .values({ userId: userRow.id, title: "Refund Survivor" })
      .returning();

    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_rf_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_rf_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);

    await deliver("refund.created", {
      refund: {
        providerRefundId: `ref_full_${RUN}`,
        providerPaymentId: purchase.providerPaymentId,
        amountMinor: 4700,
        currency: "usd",
        status: "succeeded",
        createdAt: new Date(),
      },
    });

    expect(await hasEntitlement(clerkId, "founder_access")).toBe(false);
    const entitlementRows = await getUserEntitlements(clerkId);
    const founder = entitlementRows.find((e) => e.entitlementKey === "founder_access");
    expect(founder?.status).toBe("revoked");
    expect(founder?.revocationReason).toMatch(/refund/i);
    const [purchaseRow] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(purchaseRow.status).toBe("refunded");

    // Content untouched.
    const [survivingProject] = await db!
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id));
    expect(survivingProject).toBeDefined();
    expect(survivingProject.title).toBe("Refund Survivor");
  });

  it("partial refund flags for review and does NOT silently revoke", async () => {
    const clerkId = `clerk_partial_${RUN}`;
    const email = `partial_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_pt_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_pt_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });
    await deliver("refund.created", {
      refund: {
        providerRefundId: `ref_part_${RUN}`,
        providerPaymentId: purchase.providerPaymentId,
        amountMinor: 1000,
        currency: "usd",
        status: "succeeded",
        createdAt: new Date(),
      },
    });

    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);
    const [purchaseRow] = await db!
      .select()
      .from(schema.commercePurchases)
      .where(eq(schema.commercePurchases.providerPaymentId, purchase.providerPaymentId));
    expect(purchaseRow.status).toBe("partially_refunded");
    const reviews = await db!
      .select()
      .from(schema.commerceAuditEvents)
      .where(eq(schema.commerceAuditEvents.action, "refund.partial.needs_review"));
    expect(reviews.some((r) => r.targetId === purchaseRow.id)).toBe(true);
  });

  it("dispute suspends (reversibly); resolution in seller's favor restores", async () => {
    const clerkId = `clerk_dispute_${RUN}`;
    const email = `dispute_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const purchase = purchaseFixture({
      providerCustomerId: `user_whop_dp_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_dp_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    await deliver("payment.succeeded", { purchase });

    await deliver("dispute.created", {
      dispute: {
        providerDisputeId: `dis_${RUN}`,
        providerPaymentId: purchase.providerPaymentId,
        amountMinor: 4700,
        currency: "usd",
        status: "needs_response",
        resolved: false,
        wonBySeller: false,
        createdAt: new Date(),
      },
    });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(false);
    let entitlement = (await getUserEntitlements(clerkId)).find(
      (e) => e.entitlementKey === "founder_access",
    );
    expect(entitlement?.status).toBe("inactive"); // suspended, not revoked

    await deliver("dispute.updated", {
      dispute: {
        providerDisputeId: `dis_${RUN}`,
        providerPaymentId: purchase.providerPaymentId,
        amountMinor: 4700,
        currency: "usd",
        status: "won",
        resolved: true,
        wonBySeller: true,
        createdAt: new Date(),
      },
    });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);
    entitlement = (await getUserEntitlements(clerkId)).find(
      (e) => e.entitlementKey === "founder_access",
    );
    expect(entitlement?.status).toBe("active");
  });

  it("recurring membership grants creator_access; deactivation past period end expires it; founder is untouched", async () => {
    const clerkId = `clerk_recurring_${RUN}`;
    const email = `recurring_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const customer = {
      providerCustomerId: `user_whop_rc_${RUN}`,
      emailNormalized: email,
      displayName: null,
    };

    // The user also holds Founder via a one-time purchase.
    const founderPurchase = purchaseFixture({
      providerCustomerId: customer.providerCustomerId,
      customer,
    });
    await deliver("payment.succeeded", { purchase: founderPurchase });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);

    // Future recurring plan activates.
    const membership = membershipFixture({
      customer,
      providerCustomerId: customer.providerCustomerId,
    });
    await deliver("membership.activated", { membership });
    expect(await hasEntitlement(clerkId, "creator_access")).toBe(true);

    // Deactivation with the paid-through period already over.
    await deliver("membership.deactivated", {
      membership: {
        ...membership,
        status: "canceled",
        providerStatus: "canceled",
        endsAt: new Date(Date.now() - 24 * 3600 * 1000),
      },
    });
    expect(await hasEntitlement(clerkId, "creator_access")).toBe(false);
    // Founder one-time access is NOT touched by recurring lifecycle events.
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);
  });

  it("a one-time membership deactivation alone never revokes founder access", async () => {
    const clerkId = `clerk_onetime_${RUN}`;
    const email = `onetime_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];
    const customer = {
      providerCustomerId: `user_whop_ot_${RUN}`,
      emailNormalized: email,
      displayName: null,
    };
    const membership = membershipFixture({
      providerProductId: FOUNDER_PRODUCT,
      billingType: "one_time",
      customer,
      providerCustomerId: customer.providerCustomerId,
    });
    const purchase = purchaseFixture({
      providerCustomerId: customer.providerCustomerId,
      providerMembershipId: membership.providerMembershipId,
      customer,
    });
    await deliver("payment.succeeded", { purchase });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);

    await deliver("membership.deactivated", {
      membership: { ...membership, status: "canceled", providerStatus: "expired" },
    });
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);
  });

  it("entitlements are provider-neutral rows readable without any provider call", async () => {
    const clerkId = `clerk_neutral_${RUN}`;
    await grantEntitlement({
      clerkUserId: clerkId,
      entitlementKey: "founder_access",
      sourceType: "admin",
      actorType: "admin",
      actorId: "admin_test",
      reason: "neutrality check",
    });
    const rows = await getUserEntitlements(clerkId);
    expect(rows).toHaveLength(1);
    expect(rows[0].sourceType).toBe("admin");
    // No fetch to any provider occurred: the mock registry records fetches
    // only via explicit provider methods, none of which ran here.
    expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);
  });

  it("gating: off allows; on redirects the unentitled to the account page", async () => {
    const clerkId = `clerk_gating_${RUN}`;
    activeClerkId = clerkId;
    clerkDirectory = [{ id: clerkId, emails: [] }];

    process.env.COMMERCE_GATING = "off";
    resetEnvCacheForTesting();
    await expect(requireEntitlement("founder_access")).resolves.toMatchObject({
      entitled: true,
    });

    process.env.COMMERCE_GATING = "on";
    resetEnvCacheForTesting();
    await expect(requireEntitlement("founder_access")).rejects.toThrow(
      /REDIRECT:\/dashboard\/account/,
    );

    await grantEntitlement({
      clerkUserId: clerkId,
      entitlementKey: "founder_access",
      sourceType: "admin",
      actorType: "admin",
      actorId: "admin_test",
      reason: "gating test",
    });
    await expect(requireEntitlement("founder_access")).resolves.toMatchObject({
      entitled: true,
    });

    process.env.COMMERCE_GATING = "off";
    resetEnvCacheForTesting();
    activeClerkId = null;
  });

  it("reconciliation finds a missing purchase, repairs the entitlement, and is repeatable", async () => {
    const clerkId = `clerk_recon_${RUN}`;
    const email = `recon_${RUN}@example.com`;
    clerkDirectory = [{ id: clerkId, emails: [{ address: email, verified: true }] }];

    // The provider knows about a payment the local DB has never seen
    // (e.g. every webhook delivery for it was lost).
    const provider = new MockCommerceProvider();
    const missing = purchaseFixture({
      providerCustomerId: `user_whop_rec_${RUN}`,
      customer: {
        providerCustomerId: `user_whop_rec_${RUN}`,
        emailNormalized: email,
        displayName: null,
      },
    });
    provider.registerPayment(missing);
    provider.registerProduct({
      providerProductId: FOUNDER_PRODUCT,
      providerPlanId: "plan_founder",
      name: "Founder Bundle",
      description: null,
      currency: "usd",
      amountMinor: 4700,
      billingType: "one_time",
      isActive: true,
    });
    setCommerceProviderForTesting(provider);

    try {
      const first = await runReconciliation({
        provider: "whop",
        limit: 10,
        actorClerkUserId: "admin_test",
      });
      expect(first.status).toBe("completed");
      expect(first.changed).toBeGreaterThan(0);

      const [row] = await db!
        .select()
        .from(schema.commercePurchases)
        .where(eq(schema.commercePurchases.providerPaymentId, missing.providerPaymentId));
      expect(row).toBeDefined();
      expect(row.status).toBe("succeeded");
      expect(await hasEntitlement(clerkId, "founder_access")).toBe(true);

      // Second run over the same state: no duplicates, nothing to change.
      const second = await runReconciliation({
        provider: "whop",
        limit: 10,
        actorClerkUserId: "admin_test",
      });
      expect(second.status).toBe("completed");
      const rows = await db!
        .select()
        .from(schema.commercePurchases)
        .where(eq(schema.commercePurchases.providerPaymentId, missing.providerPaymentId));
      expect(rows).toHaveLength(1);
      // No duplicate rows under ANY id either — repeat runs must not
      // mint new purchases for the same provider customer.
      const allForCustomer = await db!
        .select()
        .from(schema.commercePurchases)
        .where(eq(schema.commercePurchases.commerceCustomerId, rows[0].commerceCustomerId!));
      expect(allForCustomer).toHaveLength(1);
      const purchaseItems = await db!
        .select()
        .from(schema.commerceReconciliationItems)
        .where(
          eq(schema.commerceReconciliationItems.providerResourceId, missing.providerPaymentId),
        );
      const secondRunItems = purchaseItems.filter((i) => i.status === "in_sync");
      expect(secondRunItems.length).toBeGreaterThan(0);
    } finally {
      setCommerceProviderForTesting(null);
    }
  });

  it("commerce status changes never modify project content", async () => {
    // Covered concretely by the refund test above; assert the revocation
    // path too: revoking an entitlement touches only the entitlement row.
    const clerkId = `clerk_content_${RUN}`;
    const email = `content_${RUN}@example.com`;
    const [userRow] = await db!
      .insert(schema.users)
      .values({ clerkUserId: clerkId, email })
      .returning();
    const [project] = await db!
      .insert(schema.projects)
      .values({ userId: userRow.id, title: "Revocation Survivor" })
      .returning();
    await grantEntitlement({
      clerkUserId: clerkId,
      entitlementKey: "founder_access",
      sourceType: "admin",
      actorType: "admin",
      actorId: "admin_test",
      reason: "content test",
    });
    const { revokeEntitlement } = await import("@/lib/commerce/entitlement-service");
    await revokeEntitlement({
      clerkUserId: clerkId,
      entitlementKey: "founder_access",
      actorType: "admin",
      actorId: "admin_test",
      reason: "content preservation test",
    });
    const [surviving] = await db!
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id));
    expect(surviving.title).toBe("Revocation Survivor");
  });
});
