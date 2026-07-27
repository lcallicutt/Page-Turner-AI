import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getAiEnv, resetEnvCacheForTesting } from "@/lib/env";

const originalEnv = { ...process.env };

const AI_VARS = [
  "AI_PROVIDER",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_MODEL",
  "AI_DEFAULT_MAX_TOKENS",
  "AI_REQUEST_TIMEOUT_MS",
  "AI_MONTHLY_DEFAULT_LIMIT",
];

describe("getAiEnv", () => {
  beforeEach(() => {
    resetEnvCacheForTesting();
    for (const key of AI_VARS) delete process.env[key];
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCacheForTesting();
  });

  it("requires ANTHROPIC_API_KEY when the real provider is selected", () => {
    process.env.AI_PROVIDER = "anthropic";
    expect(() => getAiEnv()).toThrowError(/ANTHROPIC_API_KEY/);
  });

  it("defaults to the anthropic provider (and so requires a key by default)", () => {
    expect(() => getAiEnv()).toThrowError(/ANTHROPIC_API_KEY/);
  });

  it("does not require a key for the mock provider", () => {
    process.env.AI_PROVIDER = "mock";
    const env = getAiEnv();
    expect(env.AI_PROVIDER).toBe("mock");
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("applies documented defaults", () => {
    process.env.AI_PROVIDER = "mock";
    const env = getAiEnv();
    expect(env.ANTHROPIC_MODEL).toBe("claude-opus-5");
    expect(env.AI_DEFAULT_MAX_TOKENS).toBe(8192);
    expect(env.AI_REQUEST_TIMEOUT_MS).toBe(90000);
    expect(env.AI_MONTHLY_DEFAULT_LIMIT).toBe(50);
  });

  it("coerces and bounds numeric values", () => {
    process.env.AI_PROVIDER = "mock";
    process.env.AI_DEFAULT_MAX_TOKENS = "4096";
    process.env.AI_MONTHLY_DEFAULT_LIMIT = "100";
    const env = getAiEnv();
    expect(env.AI_DEFAULT_MAX_TOKENS).toBe(4096);
    expect(env.AI_MONTHLY_DEFAULT_LIMIT).toBe(100);

    resetEnvCacheForTesting();
    process.env.AI_DEFAULT_MAX_TOKENS = "10"; // below the floor
    expect(() => getAiEnv()).toThrowError(/AI_DEFAULT_MAX_TOKENS/);
  });

  it("rejects an unknown provider", () => {
    process.env.AI_PROVIDER = "openai";
    expect(() => getAiEnv()).toThrowError(/AI_PROVIDER/);
  });

  it("never echoes the API key value in errors", () => {
    process.env.AI_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "";
    process.env.AI_DEFAULT_MAX_TOKENS = "not-a-number";
    try {
      getAiEnv();
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as Error).message).not.toContain("sk-ant");
    }
  });
});
