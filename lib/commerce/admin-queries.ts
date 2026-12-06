import "server-only";
import { and, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  commerceCustomers,
  commerceEvents,
  commerceEventStatusEnum,
  commerceMatchStatusEnum,
  commerceProducts,
  commercePurchases,
  commercePurchaseStatusEnum,
  commerceReconciliationItems,
  commerceReconciliationRuns,
  entitlements,
  entitlementStatusEnum,
  type CommerceCustomerRow,
  type CommerceEventRow,
  type CommerceProductRow,
  type CommercePurchaseRow,
  type EntitlementRow,
  type ReconciliationItemRow,
  type ReconciliationRunRow,
} from "@/db/schema";
import { FOUNDER_ACCESS } from "./types";

/**
 * Read-only queries for the commerce UI (Phase 8). Nothing here mutates
 * anything, and nothing here returns webhook payloads or metadata JSON —
 * pages render only the scalar columns these selects name. Callers are
 * responsible for authorization (requireAuth / requireAdminPage).
 */

const LIST_LIMIT = 100;

export type PurchaseStatusFilter = (typeof commercePurchaseStatusEnum.enumValues)[number];
export type CustomerMatchStatusFilter = (typeof commerceMatchStatusEnum.enumValues)[number];
export type EventStatusFilter = (typeof commerceEventStatusEnum.enumValues)[number];
export type EntitlementStatusFilter = (typeof entitlementStatusEnum.enumValues)[number];

export const PURCHASE_STATUS_FILTERS = commercePurchaseStatusEnum.enumValues;
export const CUSTOMER_MATCH_STATUS_FILTERS = commerceMatchStatusEnum.enumValues;
export const EVENT_STATUS_FILTERS = commerceEventStatusEnum.enumValues;
export const ENTITLEMENT_STATUS_FILTERS = entitlementStatusEnum.enumValues;

/** Narrow an arbitrary query-string value to a known enum member. */
export function parseFilter<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
): T | undefined {
  return allowed.find((value) => value === raw);
}

/** Minor units + ISO currency → "$47.00 USD". Display only. */
export function formatMinorAmount(amountMinor: number, currency: string): string {
  return `$${(amountMinor / 100).toFixed(2)} ${currency.toUpperCase()}`;
}

/** Stable, timezone-explicit timestamp for tables. "—" when unknown. */
export function formatDateTime(date: Date | null | undefined): string {
  if (!date) return "—";
  return date.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

/** Date-only variant for user-facing pages. "—" when unknown. */
export function formatDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
}

/* ------------------------------------------------------------------ */
/* Signed-in user queries (account and purchases pages)                */
/* ------------------------------------------------------------------ */

export interface LatestPurchaseSummary {
  provider: CommercePurchaseRow["provider"];
  purchasedAt: Date | null;
}

/** The user's most recent succeeded purchase, for the account summary. */
export async function getLatestSucceededPurchaseForUser(
  clerkUserId: string,
): Promise<LatestPurchaseSummary | null> {
  const db = getDb();
  const [row] = await db
    .select({
      provider: commercePurchases.provider,
      purchasedAt: commercePurchases.purchasedAt,
    })
    .from(commercePurchases)
    .where(
      and(
        eq(commercePurchases.clerkUserId, clerkUserId),
        eq(commercePurchases.status, "succeeded"),
      ),
    )
    .orderBy(desc(commercePurchases.purchasedAt))
    .limit(1);
  return row ?? null;
}

export interface UserPurchaseListItem {
  purchaseId: string;
  productName: string | null;
  amountMinor: number;
  currency: string;
  status: CommercePurchaseRow["status"];
  purchasedAt: Date | null;
}

/** Every purchase connected to this user's account, newest first. */
export async function listUserPurchases(clerkUserId: string): Promise<UserPurchaseListItem[]> {
  const db = getDb();
  return db
    .select({
      purchaseId: commercePurchases.id,
      productName: commerceProducts.name,
      amountMinor: commercePurchases.amountMinor,
      currency: commercePurchases.currency,
      status: commercePurchases.status,
      purchasedAt: commercePurchases.purchasedAt,
    })
    .from(commercePurchases)
    .leftJoin(commerceProducts, eq(commercePurchases.commerceProductId, commerceProducts.id))
    .where(eq(commercePurchases.clerkUserId, clerkUserId))
    .orderBy(desc(commercePurchases.createdAt))
    .limit(LIST_LIMIT);
}

/* ------------------------------------------------------------------ */
/* Admin overview                                                      */
/* ------------------------------------------------------------------ */

export interface AdminOverview {
  founderPurchases: number;
  matchedCustomers: number;
  unmatchedCustomers: number;
  activeFounderEntitlements: number;
  revokedOrSuspendedEntitlements: number;
  refundedPurchases: number;
  partiallyRefundedPurchases: number;
  disputedPurchases: number;
  failedEvents: number;
  lastReconciliationRun: Pick<
    ReconciliationRunRow,
    "status" | "startedAt" | "completedAt"
  > | null;
  attention: {
    failedEvents: Pick<
      CommerceEventRow,
      "id" | "providerEventId" | "eventType" | "receivedAt" | "lastErrorCode"
    >[];
    needsReviewCustomers: Pick<
      CommerceCustomerRow,
      "id" | "providerCustomerId" | "emailNormalized" | "matchStatus" | "updatedAt"
    >[];
    partiallyRefundedPurchases: Pick<
      CommercePurchaseRow,
      "id" | "providerPaymentId" | "amountMinor" | "currency" | "refundedAt"
    >[];
  };
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const db = getDb();

  const [
    [founderPurchases],
    customerCounts,
    [activeFounder],
    [revokedOrSuspended],
    purchaseCounts,
    [failedEvents],
    [lastRun],
    attentionEvents,
    attentionCustomers,
    attentionPurchases,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(commercePurchases)
      .innerJoin(commerceProducts, eq(commercePurchases.commerceProductId, commerceProducts.id))
      .where(
        and(
          eq(commercePurchases.status, "succeeded"),
          eq(commerceProducts.grantsEntitlementKey, FOUNDER_ACCESS),
        ),
      ),
    db
      .select({ matchStatus: commerceCustomers.matchStatus, value: count() })
      .from(commerceCustomers)
      .groupBy(commerceCustomers.matchStatus),
    db
      .select({ value: count() })
      .from(entitlements)
      .where(
        and(eq(entitlements.entitlementKey, FOUNDER_ACCESS), eq(entitlements.status, "active")),
      ),
    db
      .select({ value: count() })
      .from(entitlements)
      .where(inArray(entitlements.status, ["revoked", "inactive"])),
    db
      .select({ status: commercePurchases.status, value: count() })
      .from(commercePurchases)
      .groupBy(commercePurchases.status),
    db
      .select({ value: count() })
      .from(commerceEvents)
      .where(eq(commerceEvents.processingStatus, "failed")),
    db
      .select()
      .from(commerceReconciliationRuns)
      .orderBy(desc(commerceReconciliationRuns.startedAt))
      .limit(1),
    db
      .select({
        id: commerceEvents.id,
        providerEventId: commerceEvents.providerEventId,
        eventType: commerceEvents.eventType,
        receivedAt: commerceEvents.receivedAt,
        lastErrorCode: commerceEvents.lastErrorCode,
      })
      .from(commerceEvents)
      .where(eq(commerceEvents.processingStatus, "failed"))
      .orderBy(desc(commerceEvents.receivedAt))
      .limit(20),
    db
      .select({
        id: commerceCustomers.id,
        providerCustomerId: commerceCustomers.providerCustomerId,
        emailNormalized: commerceCustomers.emailNormalized,
        matchStatus: commerceCustomers.matchStatus,
        updatedAt: commerceCustomers.updatedAt,
      })
      .from(commerceCustomers)
      .where(eq(commerceCustomers.matchStatus, "needs_review"))
      .orderBy(desc(commerceCustomers.updatedAt))
      .limit(20),
    db
      .select({
        id: commercePurchases.id,
        providerPaymentId: commercePurchases.providerPaymentId,
        amountMinor: commercePurchases.amountMinor,
        currency: commercePurchases.currency,
        refundedAt: commercePurchases.refundedAt,
      })
      .from(commercePurchases)
      .where(eq(commercePurchases.status, "partially_refunded"))
      .orderBy(desc(commercePurchases.updatedAt))
      .limit(20),
  ]);

  const customersBy = new Map(customerCounts.map((row) => [row.matchStatus, row.value]));
  const purchasesBy = new Map(purchaseCounts.map((row) => [row.status, row.value]));

  return {
    founderPurchases: founderPurchases?.value ?? 0,
    matchedCustomers: customersBy.get("matched") ?? 0,
    unmatchedCustomers: customersBy.get("unmatched") ?? 0,
    activeFounderEntitlements: activeFounder?.value ?? 0,
    revokedOrSuspendedEntitlements: revokedOrSuspended?.value ?? 0,
    refundedPurchases: purchasesBy.get("refunded") ?? 0,
    partiallyRefundedPurchases: purchasesBy.get("partially_refunded") ?? 0,
    disputedPurchases: purchasesBy.get("disputed") ?? 0,
    failedEvents: failedEvents?.value ?? 0,
    lastReconciliationRun: lastRun
      ? {
          status: lastRun.status,
          startedAt: lastRun.startedAt,
          completedAt: lastRun.completedAt,
        }
      : null,
    attention: {
      failedEvents: attentionEvents,
      needsReviewCustomers: attentionCustomers,
      partiallyRefundedPurchases: attentionPurchases,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Admin list pages                                                    */
/* ------------------------------------------------------------------ */

export type AdminProductRow = Pick<
  CommerceProductRow,
  | "id"
  | "internalKey"
  | "provider"
  | "providerProductId"
  | "providerPlanId"
  | "grantsEntitlementKey"
  | "amountMinor"
  | "currency"
  | "isActive"
  | "lastSyncedAt"
>;

export async function listProductMappings(): Promise<AdminProductRow[]> {
  const db = getDb();
  return db
    .select({
      id: commerceProducts.id,
      internalKey: commerceProducts.internalKey,
      provider: commerceProducts.provider,
      providerProductId: commerceProducts.providerProductId,
      providerPlanId: commerceProducts.providerPlanId,
      grantsEntitlementKey: commerceProducts.grantsEntitlementKey,
      amountMinor: commerceProducts.amountMinor,
      currency: commerceProducts.currency,
      isActive: commerceProducts.isActive,
      lastSyncedAt: commerceProducts.lastSyncedAt,
    })
    .from(commerceProducts)
    .orderBy(desc(commerceProducts.createdAt))
    .limit(LIST_LIMIT);
}

export type AdminCustomerRow = Pick<
  CommerceCustomerRow,
  | "id"
  | "providerCustomerId"
  | "emailNormalized"
  | "displayName"
  | "matchStatus"
  | "matchMethod"
  | "clerkUserId"
  | "matchedAt"
>;

export async function listCustomersAdmin(
  matchStatus?: CustomerMatchStatusFilter,
): Promise<AdminCustomerRow[]> {
  const db = getDb();
  const where: SQL | undefined = matchStatus
    ? eq(commerceCustomers.matchStatus, matchStatus)
    : undefined;
  return db
    .select({
      id: commerceCustomers.id,
      providerCustomerId: commerceCustomers.providerCustomerId,
      emailNormalized: commerceCustomers.emailNormalized,
      displayName: commerceCustomers.displayName,
      matchStatus: commerceCustomers.matchStatus,
      matchMethod: commerceCustomers.matchMethod,
      clerkUserId: commerceCustomers.clerkUserId,
      matchedAt: commerceCustomers.matchedAt,
    })
    .from(commerceCustomers)
    .where(where)
    .orderBy(desc(commerceCustomers.createdAt))
    .limit(LIST_LIMIT);
}

export interface AdminPurchaseRow {
  id: string;
  providerPaymentId: string;
  productInternalKey: string | null;
  amountMinor: number;
  currency: string;
  status: CommercePurchaseRow["status"];
  clerkUserId: string | null;
  purchasedAt: Date | null;
  refundedAt: Date | null;
  disputedAt: Date | null;
}

export async function listPurchasesAdmin(
  status?: PurchaseStatusFilter,
): Promise<AdminPurchaseRow[]> {
  const db = getDb();
  const where: SQL | undefined = status ? eq(commercePurchases.status, status) : undefined;
  return db
    .select({
      id: commercePurchases.id,
      providerPaymentId: commercePurchases.providerPaymentId,
      productInternalKey: commerceProducts.internalKey,
      amountMinor: commercePurchases.amountMinor,
      currency: commercePurchases.currency,
      status: commercePurchases.status,
      clerkUserId: commercePurchases.clerkUserId,
      purchasedAt: commercePurchases.purchasedAt,
      refundedAt: commercePurchases.refundedAt,
      disputedAt: commercePurchases.disputedAt,
    })
    .from(commercePurchases)
    .leftJoin(commerceProducts, eq(commercePurchases.commerceProductId, commerceProducts.id))
    .where(where)
    .orderBy(desc(commercePurchases.createdAt))
    .limit(LIST_LIMIT);
}

export type AdminEntitlementRow = Pick<
  EntitlementRow,
  | "id"
  | "clerkUserId"
  | "entitlementKey"
  | "status"
  | "sourceType"
  | "grantedAt"
  | "revokedAt"
  | "revocationReason"
>;

export async function listEntitlementsAdmin(filters: {
  status?: EntitlementStatusFilter;
  entitlementKey?: string;
}): Promise<AdminEntitlementRow[]> {
  const db = getDb();
  const conditions: SQL[] = [];
  if (filters.status) conditions.push(eq(entitlements.status, filters.status));
  if (filters.entitlementKey) {
    conditions.push(eq(entitlements.entitlementKey, filters.entitlementKey));
  }
  return db
    .select({
      id: entitlements.id,
      clerkUserId: entitlements.clerkUserId,
      entitlementKey: entitlements.entitlementKey,
      status: entitlements.status,
      sourceType: entitlements.sourceType,
      grantedAt: entitlements.grantedAt,
      revokedAt: entitlements.revokedAt,
      revocationReason: entitlements.revocationReason,
    })
    .from(entitlements)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(entitlements.createdAt))
    .limit(LIST_LIMIT);
}

export type AdminEventRow = Pick<
  CommerceEventRow,
  | "id"
  | "providerEventId"
  | "eventType"
  | "processingStatus"
  | "attemptCount"
  | "receivedAt"
  | "processedAt"
  | "lastErrorCode"
  | "lastErrorMessage"
>;

export async function listEventsAdmin(status?: EventStatusFilter): Promise<AdminEventRow[]> {
  const db = getDb();
  const where: SQL | undefined = status
    ? eq(commerceEvents.processingStatus, status)
    : undefined;
  return db
    .select({
      id: commerceEvents.id,
      providerEventId: commerceEvents.providerEventId,
      eventType: commerceEvents.eventType,
      processingStatus: commerceEvents.processingStatus,
      attemptCount: commerceEvents.attemptCount,
      receivedAt: commerceEvents.receivedAt,
      processedAt: commerceEvents.processedAt,
      lastErrorCode: commerceEvents.lastErrorCode,
      lastErrorMessage: commerceEvents.lastErrorMessage,
    })
    .from(commerceEvents)
    .where(where)
    .orderBy(desc(commerceEvents.receivedAt))
    .limit(LIST_LIMIT);
}

export type AdminReconciliationRun = Pick<
  ReconciliationRunRow,
  | "id"
  | "status"
  | "startedAt"
  | "completedAt"
  | "recordsChecked"
  | "recordsChanged"
  | "errorsCount"
  | "summary"
>;

export async function listReconciliationRuns(): Promise<AdminReconciliationRun[]> {
  const db = getDb();
  return db
    .select({
      id: commerceReconciliationRuns.id,
      status: commerceReconciliationRuns.status,
      startedAt: commerceReconciliationRuns.startedAt,
      completedAt: commerceReconciliationRuns.completedAt,
      recordsChecked: commerceReconciliationRuns.recordsChecked,
      recordsChanged: commerceReconciliationRuns.recordsChanged,
      errorsCount: commerceReconciliationRuns.errorsCount,
      summary: commerceReconciliationRuns.summary,
    })
    .from(commerceReconciliationRuns)
    .orderBy(desc(commerceReconciliationRuns.startedAt))
    .limit(LIST_LIMIT);
}

export type AdminReconciliationItem = Pick<
  ReconciliationItemRow,
  "id" | "resourceType" | "providerResourceId" | "status" | "action" | "notes"
>;

export async function listReconciliationItemsForRun(
  runId: string,
): Promise<AdminReconciliationItem[]> {
  const db = getDb();
  return db
    .select({
      id: commerceReconciliationItems.id,
      resourceType: commerceReconciliationItems.resourceType,
      providerResourceId: commerceReconciliationItems.providerResourceId,
      status: commerceReconciliationItems.status,
      action: commerceReconciliationItems.action,
      notes: commerceReconciliationItems.notes,
    })
    .from(commerceReconciliationItems)
    .where(eq(commerceReconciliationItems.runId, runId))
    .orderBy(desc(commerceReconciliationItems.createdAt))
    .limit(LIST_LIMIT);
}
