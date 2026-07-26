import type { z } from "zod";

/**
 * Uniform result shape for every server action. Errors are always
 * user-facing strings chosen by us — database errors are logged by name only
 * and never forwarded to the client.
 */
export type ActionResult<T = void> =
  { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export function success<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function failure(
  error: string,
  fieldErrors?: Record<string, string[]>,
): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}

/** Convert a Zod failure into field errors without leaking internals. */
export function fromZodError(error: z.ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return {
    ok: false,
    error: "Please check the highlighted fields and try again.",
    fieldErrors,
  };
}

/**
 * Log an unexpected error safely. Only the error *name* is recorded — never
 * the message, stack, or any planning content the user wrote.
 */
export function logSafely(scope: string, error: unknown): void {
  console.error(`[${scope}] ${error instanceof Error ? error.name : "UnknownError"}`);
}

export const GENERIC_ERROR = "Something went wrong. Please try again.";
export const NOT_FOUND_ERROR = "That project could not be found.";
