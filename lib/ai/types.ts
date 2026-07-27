import type { z } from "zod";

/**
 * Every AI feature in PageTurner is a *structured generation*: a versioned
 * prompt goes in, a Zod-validated object comes out. Providers implement this
 * one interface, so the rest of the app never knows which vendor (or the
 * test mock) produced a result.
 */

export const GENERATION_KINDS = [
  "positioning",
  "titles",
  "outline",
  "outline-chapter",
] as const;

export type GenerationKind = (typeof GENERATION_KINDS)[number];

export function isGenerationKind(value: unknown): value is GenerationKind {
  return typeof value === "string" && (GENERATION_KINDS as readonly string[]).includes(value);
}

export interface StructuredGenerationRequest<Schema extends z.ZodType> {
  /** What is being generated — recorded with every generation. */
  kind: GenerationKind;
  /** Version identifier of the prompt template that built this request. */
  promptVersion: string;
  /** System instructions. Never contains user-authored content. */
  system: string;
  /** The user turn: task framing plus delimited, sanitized user data. */
  user: string;
  /** Zod schema the provider must satisfy. */
  schema: Schema;
  /** Override for the configured default max output tokens. */
  maxTokens?: number;
}

export interface StructuredGenerationResult<T> {
  output: T;
  /** Model identifier reported by the provider (or "mock"). */
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProvider {
  readonly name: "anthropic" | "mock";
  generateStructured<Schema extends z.ZodType>(
    request: StructuredGenerationRequest<Schema>,
  ): Promise<StructuredGenerationResult<z.infer<Schema>>>;
}
