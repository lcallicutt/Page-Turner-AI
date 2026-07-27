/**
 * AI error taxonomy. Raw provider errors never leave the AI layer — they are
 * mapped to one of these codes, and only the safe user-facing message below
 * is ever shown to the client.
 */

export type AiErrorCode =
  | "configuration"
  | "rate-limited"
  | "timeout"
  | "overloaded"
  | "refusal"
  | "invalid-output"
  | "provider"
  | "usage-limit"
  | "duplicate-request";

export class AiError extends Error {
  readonly code: AiErrorCode;
  /** Whether the user can reasonably retry the same request. */
  readonly retryable: boolean;

  constructor(code: AiErrorCode, message: string, options?: { retryable?: boolean }) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
  }
}

/**
 * User-facing messages, keyed by error code. These are the only AI error
 * strings the client ever sees — provider messages may contain request
 * details and are logged (by name) server-side instead.
 */
export const AI_USER_MESSAGES: Record<AiErrorCode, string> = {
  configuration:
    "AI generation is not configured yet. Please contact support if this keeps happening.",
  "rate-limited": "The AI service is busy right now. Please try again in a minute.",
  timeout: "That request took too long. Please try again.",
  overloaded: "The AI service is temporarily overloaded. Please try again shortly.",
  refusal: "The AI declined to generate a result for this content. Try rewording your plan.",
  "invalid-output": "The AI returned an unexpected result. Please try again.",
  provider: "AI generation failed. Please try again.",
  "usage-limit":
    "You've reached your monthly AI generation limit. It resets at the start of next month.",
  "duplicate-request": "That generation is already running. Give it a moment to finish.",
};

/** Resolve any thrown value to a safe, user-facing message. */
export function userMessageForAiError(error: unknown): string {
  if (error instanceof AiError) return AI_USER_MESSAGES[error.code];
  return AI_USER_MESSAGES.provider;
}
