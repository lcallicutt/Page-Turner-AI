import "server-only";
import { z } from "zod";
import { CommerceError } from "../../errors";
import type { NormalizedCommerceEvent } from "../../types";
import { createWhopWebhookVerifier } from "./client";
import { mapDispute, mapMembership, mapPayment, mapRefund } from "./mapper";
import {
  whopDisputeSchema,
  whopEnvelopeSchema,
  whopMembershipSchema,
  whopPaymentSchema,
  whopRefundSchema,
} from "./schemas";

/**
 * Whop webhook verification + normalization.
 *
 * Order is non-negotiable:
 * 1. Verify the signature over the RAW body via the official SDK
 *    (`client.webhooks.unwrap`, Standard Webhooks HMAC). Any failure is
 *    CommerceError("invalid-signature") — the body is never parsed first.
 * 2. Parse the envelope and the family-specific `data` with zod. The zod
 *    schemas only carry the fields processing reads, and zod strips
 *    unknown keys — so the parsed result doubles as the REDACTED payload
 *    that gets persisted (card metadata, addresses, and risk signals are
 *    never among the parsed fields).
 * 3. Map to the provider-neutral event. Unknown event types come back
 *    kind:"unknown" — persisted and ignored safely, never a crash and
 *    never a grant.
 */
export function verifyAndNormalizeWhopWebhook(
  rawBody: string,
  headers: Record<string, string>,
): NormalizedCommerceEvent {
  const verifier = createWhopWebhookVerifier();
  try {
    verifier.webhooks.unwrap(rawBody, { headers });
  } catch (error) {
    if (error instanceof CommerceError) throw error;
    throw new CommerceError("invalid-signature", "Webhook signature verification failed");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(rawBody);
  } catch {
    throw new CommerceError("invalid-payload", "Webhook body is not valid JSON");
  }

  const envelope = whopEnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    throw new CommerceError("invalid-payload", "Webhook body is not an event envelope");
  }

  const { id, type, api_version, timestamp, data } = envelope.data;
  const occurredAt = timestamp ? safeDate(timestamp) : null;

  const base = {
    provider: "whop" as const,
    providerEventId: id,
    eventType: type,
    apiVersion: api_version ?? null,
    occurredAt,
  };

  const family = type.split(".")[0];

  if (family === "payment") {
    const parsed = parseData(whopPaymentSchema, data, type);
    const purchase = mapPayment(parsed);
    return {
      ...base,
      kind: "payment",
      resourceId: purchase.providerPaymentId,
      purchase,
      redactedPayload: { id, type, data: parsed },
    };
  }

  if (family === "membership") {
    const parsed = parseData(whopMembershipSchema, data, type);
    const membership = mapMembership(parsed);
    return {
      ...base,
      kind: "membership",
      resourceId: membership.providerMembershipId,
      membership,
      redactedPayload: { id, type, data: parsed },
    };
  }

  if (family === "refund") {
    const parsed = parseData(whopRefundSchema, data, type);
    const refund = mapRefund(parsed);
    return {
      ...base,
      kind: "refund",
      resourceId: refund.providerRefundId,
      refund,
      redactedPayload: { id, type, data: parsed },
    };
  }

  if (family === "dispute") {
    const parsed = parseData(whopDisputeSchema, data, type);
    const dispute = mapDispute(parsed);
    return {
      ...base,
      kind: "dispute",
      resourceId: dispute.providerDisputeId,
      dispute,
      redactedPayload: { id, type, data: parsed },
    };
  }

  // Unknown family: persist the envelope identity only — no payload data
  // is retained for event types nothing reads.
  return {
    ...base,
    kind: "unknown",
    resourceId: null,
    redactedPayload: { id, type },
  };
}

function parseData<T>(schema: z.ZodType<T>, data: unknown, eventType: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new CommerceError(
      "invalid-payload",
      `Webhook data for ${eventType} does not match the expected shape`,
    );
  }
  return result.data;
}

function safeDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
