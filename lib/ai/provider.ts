import "server-only";

import { getAiEnv } from "@/lib/env";
import { createAnthropicProvider } from "./providers/anthropic";
import { createMockProvider } from "./providers/mock";
import type { AiProvider } from "./types";

let cachedProvider: AiProvider | null = null;

/**
 * Resolve the configured AI provider. `AI_PROVIDER=mock` swaps in the
 * deterministic offline provider — used by tests and credential-free local
 * development. Everything above this module is provider-agnostic.
 */
export function getAiProvider(): AiProvider {
  if (cachedProvider) return cachedProvider;
  const env = getAiEnv();
  cachedProvider =
    env.AI_PROVIDER === "mock" ? createMockProvider() : createAnthropicProvider(env);
  return cachedProvider;
}

/** Test-only helper mirroring resetEnvCacheForTesting. */
export function resetAiProviderForTesting() {
  cachedProvider = null;
}
