import "server-only";
import { getCommerceEnv } from "@/lib/env";
import { MockCommerceProvider } from "./providers/mock/mock-provider";
import type { CommerceProvider } from "./providers/types";
import { WhopCommerceProvider } from "./providers/whop/whop-provider";

/**
 * Provider selection. COMMERCE_PROVIDER=mock keeps every automated test
 * and credential-free dev environment off the network; the mock still
 * enforces webhook signatures, so nothing downstream gets laxer in tests.
 *
 * The mock is a singleton so test setup can register fixtures on the same
 * instance the code under test resolves. `setCommerceProviderForTesting`
 * exists for unit tests that need a bespoke instance.
 */

let testingOverride: CommerceProvider | null = null;
let sharedMock: MockCommerceProvider | null = null;

export function getMockCommerceProvider(): MockCommerceProvider {
  if (!sharedMock) sharedMock = new MockCommerceProvider();
  return sharedMock;
}

export function getCommerceProvider(): CommerceProvider {
  if (testingOverride) return testingOverride;
  const env = getCommerceEnv();
  if (env.COMMERCE_PROVIDER === "mock") return getMockCommerceProvider();
  return new WhopCommerceProvider();
}

export function setCommerceProviderForTesting(provider: CommerceProvider | null): void {
  testingOverride = provider;
}

export function resetMockCommerceProviderForTesting(): void {
  sharedMock = null;
}
