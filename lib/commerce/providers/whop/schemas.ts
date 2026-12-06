import { z } from "zod";

/**
 * Defense-in-depth validation of the Whop fields the mapper actually
 * reads. Signature verification proves WHO sent a payload; these schemas
 * prove it has the SHAPE processing depends on, so a malformed-but-signed
 * body becomes a typed "invalid-payload" instead of a crash mid-processor.
 *
 * Everything is `.passthrough()`-free and optional-tolerant: unknown extra
 * fields are simply not read, and absent optional fields normalize to
 * null. Only the envelope and the ids are hard requirements.
 */

export const whopEnvelopeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  api_version: z.string().optional(),
  timestamp: z.string().optional(),
  data: z.unknown(),
});

const whopUserSchema = z.object({
  id: z.string(),
  email: z.string().nullish(),
  name: z.string().nullish(),
  username: z.string().nullish(),
});

const idOnlySchema = z.object({ id: z.string() });

const whopPlanRefSchema = z.object({
  id: z.string(),
  plan_type: z.enum(["renewal", "one_time"]).nullish(),
});

/** The subset of a Whop Payment the payment processors read. */
export const whopPaymentSchema = z.object({
  id: z.string().min(1),
  status: z.string().nullish(),
  substatus: z.string().nullish(),
  currency: z.string().nullish(),
  /** Decimal major units, e.g. 47 for $47.00. */
  total: z.number().nullish(),
  subtotal: z.number().nullish(),
  refunded_amount: z.number().nullish(),
  paid_at: z.string().nullish(),
  created_at: z.string().nullish(),
  refunded_at: z.string().nullish(),
  billing_reason: z.string().nullish(),
  user: whopUserSchema.nullish(),
  member: idOnlySchema.nullish(),
  membership: z.object({ id: z.string(), status: z.string().nullish() }).nullish(),
  product: z.object({ id: z.string(), title: z.string().nullish() }).nullish(),
  plan: whopPlanRefSchema.nullish(),
  promo_code: z.object({ id: z.string(), code: z.string().nullish() }).nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
});

/** The subset of a Whop Membership the membership processors read. */
export const whopMembershipSchema = z.object({
  id: z.string().min(1),
  status: z.string().nullish(),
  cancel_at_period_end: z.boolean().nullish(),
  canceled_at: z.string().nullish(),
  created_at: z.string().nullish(),
  joined_at: z.string().nullish(),
  renewal_period_start: z.string().nullish(),
  renewal_period_end: z.string().nullish(),
  user: whopUserSchema.nullish(),
  member: idOnlySchema.nullish(),
  product: z.object({ id: z.string(), title: z.string().nullish() }).nullish(),
  plan: whopPlanRefSchema.nullish(),
});

/** The subset of a Whop Refund the refund processors read. */
export const whopRefundSchema = z.object({
  id: z.string().min(1),
  /** Decimal major units. */
  amount: z.number().nullish(),
  currency: z.string().nullish(),
  status: z.string().nullish(),
  created_at: z.string().nullish(),
  payment: z.object({ id: z.string() }).nullish(),
});

/** The subset of a Whop Dispute the dispute processors read. */
export const whopDisputeSchema = z.object({
  id: z.string().min(1),
  amount: z.number().nullish(),
  currency: z.string().nullish(),
  status: z.string().nullish(),
  created_at: z.string().nullish(),
  payment: z.object({ id: z.string() }).nullish(),
});

/** The subset of a Whop Product the catalog sync reads. */
export const whopProductSchema = z.object({
  id: z.string().min(1),
  title: z.string().nullish(),
  description: z.string().nullish(),
  visibility: z.string().nullish(),
});

/** The subset of a Whop Plan the catalog sync reads. */
export const whopPlanSchema = z.object({
  id: z.string().min(1),
  plan_type: z.enum(["renewal", "one_time"]).nullish(),
  currency: z.string().nullish(),
  /** Decimal major units. */
  renewal_price: z.union([z.number(), z.string()]).nullish(),
  initial_price: z.union([z.number(), z.string()]).nullish(),
  visibility: z.string().nullish(),
  product: z.object({ id: z.string() }).nullish(),
});

export type WhopPaymentData = z.infer<typeof whopPaymentSchema>;
export type WhopMembershipData = z.infer<typeof whopMembershipSchema>;
export type WhopRefundData = z.infer<typeof whopRefundSchema>;
export type WhopDisputeData = z.infer<typeof whopDisputeSchema>;
