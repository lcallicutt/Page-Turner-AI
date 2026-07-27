import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getDb } from "@/lib/db";
import { resetEnvCacheForTesting } from "@/lib/env";

/**
 * Regression guard for a bug that shipped silently: `getDb()` used to
 * return Drizzle's **neon-http** client, which rejects every transaction
 * with "No transactions support in neon-http driver". Because the
 * integration tests connect through `node-postgres` (which does support
 * transactions), nothing in the suite noticed that project creation,
 * chapter-plan saves, planning completion, and outline versioning all
 * threw in production.
 *
 * This test asserts the property the app actually depends on — the
 * configured driver can open an interactive transaction — by checking the
 * session implementation rather than opening a network connection.
 */

const originalEnv = { ...process.env };

beforeEach(() => {
  resetEnvCacheForTesting();
  process.env.DATABASE_URL = "postgresql://user:pass@example.neon.tech/db?sslmode=require";
  process.env.CLERK_SECRET_KEY = "sk_test_dummy";
});

afterEach(() => {
  process.env = { ...originalEnv };
  resetEnvCacheForTesting();
});

describe("database driver", () => {
  it("uses a driver that supports interactive transactions", () => {
    const db = getDb();
    // Deliberate introspection: `session` is a runtime implementation
    // detail Drizzle does not surface on the public type, and its class is
    // what distinguishes the transaction-capable driver from the HTTP one.
    const { session } = db as unknown as { session: object };
    const sessionName = Object.getPrototypeOf(session).constructor.name;

    // The HTTP session is the one that throws on transaction().
    expect(sessionName).not.toBe("NeonHttpSession");
    expect(sessionName).toBe("NeonSession");
  });

  it("exposes a transaction method for the code paths that need one", () => {
    const db = getDb();
    expect(typeof db.transaction).toBe("function");
  });

  it("reuses one client across calls", () => {
    expect(getDb()).toBe(getDb());
  });
});
