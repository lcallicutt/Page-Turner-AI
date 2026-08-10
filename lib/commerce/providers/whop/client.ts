import "server-only";
import Whop from "@whop/sdk";
import { getCommerceEnv } from "@/lib/env";
import { CommerceError } from "../../errors";

/**
 * Server-side Whop client factory. The ONLY place a Whop client is
 * constructed; credentials never leave the server and are never defaulted
 * from ambient env by the SDK — we pass them explicitly so a missing key
 * is a typed, catchable failure instead of an SDK surprise.
 *
 * WHOP_ENVIRONMENT selects the API base:
 * - production → https://api.whop.com/api/v1 (the SDK default)
 * - sandbox    → https://sandbox.whop.com/api/v1
 * WHOP_BASE_URL overrides both when Whop's published endpoints change.
 * Sandbox and production must use SEPARATE companies, API keys, and
 * webhook secrets — never reuse production credentials in sandbox
 * (docs/whop-sandbox.md).
 */

const PRODUCTION_BASE_URL = "https://api.whop.com/api/v1";
const SANDBOX_BASE_URL = "https://sandbox.whop.com/api/v1";

export function whopBaseUrl(): string {
  const env = getCommerceEnv();
  if (env.WHOP_BASE_URL) return env.WHOP_BASE_URL;
  return env.WHOP_ENVIRONMENT === "production" ? PRODUCTION_BASE_URL : SANDBOX_BASE_URL;
}

/** True when enough configuration exists to talk to the Whop API. */
export function isWhopApiConfigured(): boolean {
  return Boolean(getCommerceEnv().WHOP_API_KEY);
}

/** True when webhook signature verification can run. */
export function isWhopWebhookConfigured(): boolean {
  return Boolean(getCommerceEnv().WHOP_WEBHOOK_SECRET);
}

export function createWhopClient(): Whop {
  const env = getCommerceEnv();
  if (!env.WHOP_API_KEY) {
    throw new CommerceError(
      "not-configured",
      "WHOP_API_KEY is not set; Whop API operations are unavailable",
    );
  }
  return new Whop({
    apiKey: env.WHOP_API_KEY,
    webhookKey: env.WHOP_WEBHOOK_SECRET ?? null,
    baseURL: whopBaseUrl(),
  });
}

/**
 * A client for webhook verification only. Verification needs the webhook
 * secret but NOT the API key, so a deployment that only receives webhooks
 * stays functional without full API credentials.
 */
export function createWhopWebhookVerifier(): Whop {
  const env = getCommerceEnv();
  if (!env.WHOP_WEBHOOK_SECRET) {
    throw new CommerceError(
      "not-configured",
      "WHOP_WEBHOOK_SECRET is not set; webhook verification is unavailable",
    );
  }
  return new Whop({
    apiKey: env.WHOP_API_KEY ?? "webhook-verification-only",
    webhookKey: env.WHOP_WEBHOOK_SECRET,
    baseURL: whopBaseUrl(),
  });
}
