import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

import type { AiEnv } from "@/lib/env";
import { AiError } from "../errors";
import type {
  AiProvider,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from "../types";

/**
 * Map an SDK error onto our taxonomy. Most-specific classes first; the raw
 * provider message never leaves this module.
 */
function mapAnthropicError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new AiError("timeout", "Anthropic request timed out", { retryable: true });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AiError("rate-limited", "Anthropic rate limit hit", { retryable: true });
  }
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return new AiError("configuration", "Anthropic credentials rejected");
  }
  if (error instanceof Anthropic.InternalServerError) {
    return new AiError("overloaded", "Anthropic service unavailable", {
      retryable: true,
    });
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new AiError("provider", "Could not reach Anthropic", { retryable: true });
  }
  if (error instanceof Anthropic.APIError) {
    return new AiError("provider", `Anthropic request failed (${error.status ?? "?"})`);
  }
  return new AiError("provider", "Unexpected AI provider failure");
}

export function createAnthropicProvider(env: AiEnv): AiProvider {
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    timeout: env.AI_REQUEST_TIMEOUT_MS,
    maxRetries: 2,
  });

  return {
    name: "anthropic",

    async generateStructured<Schema extends z.ZodType>(
      request: StructuredGenerationRequest<Schema>,
    ): Promise<StructuredGenerationResult<z.infer<Schema>>> {
      try {
        const message = await client.messages.parse({
          model: env.ANTHROPIC_MODEL,
          max_tokens: request.maxTokens ?? env.AI_DEFAULT_MAX_TOKENS,
          system: request.system,
          messages: [{ role: "user", content: request.user }],
          output_config: { format: zodOutputFormat(request.schema) },
        });

        if (message.stop_reason === "refusal") {
          throw new AiError("refusal", "Model declined to generate");
        }
        if (message.stop_reason === "max_tokens") {
          throw new AiError("invalid-output", "Generation was truncated", {
            retryable: true,
          });
        }
        if (message.parsed_output === null || message.parsed_output === undefined) {
          throw new AiError("invalid-output", "No parsed output returned", {
            retryable: true,
          });
        }

        return {
          output: message.parsed_output,
          model: message.model,
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
        };
      } catch (error) {
        throw mapAnthropicError(error);
      }
    },
  };
}
