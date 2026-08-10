import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getCommerceEnv } from "@/lib/env";

/**
 * GET /api/health — unauthenticated liveness/readiness probe.
 *
 * Reports booleans only: application up, database reachable, and whether
 * commerce configuration is present. No secret values, no company ids,
 * no connection details — a health endpoint must be safe to expose to a
 * monitoring vendor.
 */
export async function GET() {
  let database = false;
  try {
    await getDb().execute(sql`select 1`);
    database = true;
  } catch {
    database = false;
  }

  let commerceConfigured = false;
  try {
    const env = getCommerceEnv();
    commerceConfigured = Boolean(env.WHOP_API_KEY && env.WHOP_WEBHOOK_SECRET);
  } catch {
    commerceConfigured = false;
  }

  const healthy = database;
  return NextResponse.json(
    {
      ok: healthy,
      application: true,
      database,
      commerceConfigured,
    },
    { status: healthy ? 200 : 503 },
  );
}
