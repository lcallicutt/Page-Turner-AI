import { NextResponse, type NextRequest } from "next/server";
import { CommerceError, logCommerceSafely } from "@/lib/commerce/errors";
import { getCommerceProvider } from "@/lib/commerce/provider-registry";
import { ingestCommerceEvent } from "@/lib/commerce/commerce-service";

/**
 * POST /api/webhooks/whop — the commerce event inlet.
 *
 * This route is necessarily unauthenticated (Whop is the caller, not a
 * browser session); its gate is SIGNATURE VERIFICATION over the raw
 * request body, which runs before anything is parsed or stored:
 *
 * 1. Read the raw body (no framework parsing first).
 * 2. Verify + normalize via the provider adapter — invalid signatures are
 *    rejected 401 with a generic message; nothing about the failure is
 *    reflected back.
 * 3. Persist the event first, then process (idempotent on the provider
 *    event id). A redelivered, already-processed event returns 200
 *    without acting twice.
 * 4. Processing failures return 500 so Whop retries — the event row keeps
 *    the failure for the admin dashboard, and retries are safe because
 *    every processor is a current-state upsert.
 *
 * No internal exception detail ever leaves this route, and nothing about
 * the request is logged beyond safe names. Response bodies never grant
 * anything: access decisions live in the entitlement service, driven by
 * the verified stored records this route produced.
 */
export async function POST(request: NextRequest) {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ ok: false, error: "Unreadable body" }, { status: 400 });
  }

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });

  let provider;
  try {
    provider = getCommerceProvider();
  } catch (error) {
    logCommerceSafely("webhook provider init", error);
    return NextResponse.json({ ok: false, error: "Not configured" }, { status: 503 });
  }

  try {
    const event = provider.verifyWebhook(rawBody, headers);
    const result = await ingestCommerceEvent(event, rawBody);
    if (result.status === "failed") {
      // Ask the provider to retry; the stored event row carries the state.
      return NextResponse.json({ ok: false, error: "Processing failed" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, duplicate: result.duplicate });
  } catch (error) {
    if (error instanceof CommerceError) {
      if (error.code === "invalid-signature") {
        return NextResponse.json({ ok: false, error: "Invalid signature" }, { status: 401 });
      }
      if (error.code === "invalid-payload") {
        return NextResponse.json({ ok: false, error: "Invalid payload" }, { status: 400 });
      }
      if (error.code === "not-configured") {
        return NextResponse.json({ ok: false, error: "Not configured" }, { status: 503 });
      }
    }
    logCommerceSafely("webhook ingestion", error);
    return NextResponse.json({ ok: false, error: "Processing failed" }, { status: 500 });
  }
}
