import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getServerEnv, resetEnvCacheForTesting } from "@/lib/env";

const originalEnv = { ...process.env };

describe("getServerEnv", () => {
  beforeEach(() => {
    resetEnvCacheForTesting();
    delete process.env.DATABASE_URL;
    delete process.env.CLERK_SECRET_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCacheForTesting();
  });

  it("throws a descriptive error listing missing variables", () => {
    expect(() => getServerEnv()).toThrowError(/DATABASE_URL/);
    expect(() => getServerEnv()).toThrowError(/CLERK_SECRET_KEY/);
  });

  it("rejects a non-postgres DATABASE_URL", () => {
    process.env.DATABASE_URL = "mysql://user:pass@host/db";
    process.env.CLERK_SECRET_KEY = "sk_test_dummy";
    expect(() => getServerEnv()).toThrowError(/PostgreSQL/);
  });

  it("accepts valid configuration", () => {
    process.env.DATABASE_URL = "postgresql://user:pass@host.neon.tech/db?sslmode=require";
    process.env.CLERK_SECRET_KEY = "sk_test_dummy";
    const env = getServerEnv();
    expect(env.DATABASE_URL).toContain("postgresql://");
    expect(env.CLERK_SECRET_KEY).toBe("sk_test_dummy");
  });

  it("never includes variable values in error messages", () => {
    process.env.DATABASE_URL = "mysql://secret-value@host/db";
    process.env.CLERK_SECRET_KEY = "sk_test_dummy";
    try {
      getServerEnv();
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as Error).message).not.toContain("secret-value");
    }
  });
});
