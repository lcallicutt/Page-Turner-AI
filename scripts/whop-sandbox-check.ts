/**
 * Whop sandbox verification — manual, never part of the normal test
 * suite, never run against production automatically.
 *
 * Usage (docs/whop-sandbox.md):
 *   WHOP_ENVIRONMENT=sandbox \
 *   WHOP_API_KEY=… WHOP_COMPANY_ID=… WHOP_WEBHOOK_SECRET=… \
 *   WHOP_FOUNDER_PRODUCT_ID=prod_… \
 *   npx tsx scripts/whop-sandbox-check.ts
 *
 * Checks, in order, stopping on hard failures:
 *   1. Environment is sandbox (refuses to run against production unless
 *      --allow-production is passed explicitly).
 *   2. API connectivity (list webhooks for the company).
 *   3. The mapped Founder product exists and is fetchable.
 *   4. Webhook secret is configured (verification-readiness).
 *   5. Recent payments are listable (read-only).
 *
 * Read-only by design: it creates nothing, charges nothing, and mutates
 * nothing. Checkout, payment.succeeded, entitlement, refund, and dispute
 * flows are exercised interactively per docs/first-paid-customer.md.
 */
import Whop from "@whop/sdk";

const ALLOW_PRODUCTION = process.argv.includes("--allow-production");

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function ok(message: string) {
  console.log(`✓ ${message}`);
}

async function main() {
  const environment = process.env.WHOP_ENVIRONMENT ?? "sandbox";
  if (environment !== "sandbox" && !ALLOW_PRODUCTION) {
    fail(
      "WHOP_ENVIRONMENT is not 'sandbox'. This script targets the sandbox; pass --allow-production only for a deliberate production read-only check.",
    );
  }
  ok(`Environment: ${environment}`);

  const apiKey = process.env.WHOP_API_KEY;
  const companyId = process.env.WHOP_COMPANY_ID;
  const webhookSecret = process.env.WHOP_WEBHOOK_SECRET;
  const founderProductId = process.env.WHOP_FOUNDER_PRODUCT_ID;
  if (!apiKey) fail("WHOP_API_KEY is not set.");
  if (!companyId) fail("WHOP_COMPANY_ID is not set.");

  const baseURL =
    process.env.WHOP_BASE_URL ??
    (environment === "production"
      ? "https://api.whop.com/api/v1"
      : "https://sandbox.whop.com/api/v1");
  const client = new Whop({ apiKey, webhookKey: webhookSecret ?? null, baseURL });
  ok(`API base: ${baseURL}`);

  // 2. Connectivity: list webhook endpoints for the company.
  try {
    const page = await client.webhooks.list({ company_id: companyId });
    const hooks = page.data ?? [];
    ok(`API connectivity confirmed (webhook endpoints visible: ${hooks.length})`);
  } catch (error) {
    fail(
      `API connectivity failed: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  }

  // 3. Founder product mapping resolves.
  if (founderProductId) {
    try {
      const product = await client.products.retrieve(founderProductId);
      ok(`Founder product found: ${founderProductId} ("${product.title ?? "untitled"}")`);
    } catch {
      fail(`Founder product ${founderProductId} could not be fetched in this environment.`);
    }
  } else {
    console.log("– WHOP_FOUNDER_PRODUCT_ID not set; skipping product check.");
  }

  // 4. Webhook readiness.
  if (webhookSecret) {
    ok("Webhook secret configured (signature verification ready).");
  } else {
    console.log("– WHOP_WEBHOOK_SECRET not set; webhook verification NOT ready.");
  }

  // 5. Payments listable (read-only).
  try {
    let count = 0;
    for await (const _payment of client.payments.list({})) {
      count += 1;
      if (count >= 5) break;
    }
    ok(`Payments listable (sampled ${count}).`);
  } catch (error) {
    fail(`Listing payments failed: ${error instanceof Error ? error.message : "unknown"}`);
  }

  console.log("\nSandbox verification passed. Next: interactive checkout + webhook tests");
  console.log("per docs/first-paid-customer.md.");
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : "Sandbox check failed");
});
