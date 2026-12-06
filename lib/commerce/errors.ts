/**
 * Typed commerce failures. Codes are stable so callers can branch without
 * string-matching messages, and messages are safe to log — they never
 * contain payloads, secrets, or personal data.
 */
export type CommerceErrorCode =
  | "not-configured"
  | "invalid-signature"
  | "invalid-payload"
  | "provider-error"
  | "not-found"
  | "conflict"
  | "forbidden";

export class CommerceError extends Error {
  readonly code: CommerceErrorCode;

  constructor(code: CommerceErrorCode, message: string) {
    super(message);
    this.name = "CommerceError";
    this.code = code;
  }
}

/** Name-only logging, matching the application-wide convention. */
export function logCommerceSafely(context: string, error: unknown): void {
  const label =
    error instanceof CommerceError
      ? `CommerceError:${error.code}`
      : error instanceof Error
        ? error.name
        : "UnknownError";
  console.error(`[commerce] ${context}: ${label}`);
}
