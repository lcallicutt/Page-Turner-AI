import { z } from "zod";

/**
 * Server-side environment variables. Validated lazily so that builds and
 * tooling that never touch the database or auth do not require real values.
 */
const serverEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_URL must be a PostgreSQL connection string",
    ),
  CLERK_SECRET_KEY: z.string().min(1, "CLERK_SECRET_KEY is required"),
});

const clientEnvSchema = z.object({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z
    .string()
    .min(1, "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is required"),
});

/**
 * AI configuration. Kept separate from the core server schema so database
 * tooling, migrations, and non-AI pages never demand an Anthropic key.
 * Validated lazily by the AI service the first time a generation runs.
 */
const aiEnvSchema = z
  .object({
    AI_PROVIDER: z.enum(["anthropic", "mock"]).default("anthropic"),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().min(1).default("claude-opus-5"),
    AI_DEFAULT_MAX_TOKENS: z.coerce.number().int().min(256).max(64000).default(8192),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(90000),
    AI_MONTHLY_DEFAULT_LIMIT: z.coerce.number().int().min(0).default(50),
  })
  .superRefine((env, ctx) => {
    // The key is only mandatory when the real provider is selected; the mock
    // provider powers tests and local development without credentials.
    if (env.AI_PROVIDER === "anthropic" && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "ANTHROPIC_API_KEY is required when AI_PROVIDER is 'anthropic'",
      });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type AiEnv = z.infer<typeof aiEnvSchema>;

let cachedServerEnv: ServerEnv | null = null;
let cachedAiEnv: AiEnv | null = null;

/**
 * Parse and cache server environment variables. Throws a descriptive error
 * listing every missing/invalid variable, without echoing any values.
 */
export function getServerEnv(): ServerEnv {
  if (cachedServerEnv) return cachedServerEnv;

  const result = serverEnvSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY,
  });

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid server environment configuration:\n${issues}\nSee .env.example for the required variables.`,
    );
  }

  cachedServerEnv = result.data;
  return cachedServerEnv;
}

/**
 * Parse and cache AI environment variables. Throws a descriptive error that
 * names the offending variables without echoing any values.
 */
export function getAiEnv(): AiEnv {
  if (cachedAiEnv) return cachedAiEnv;

  const result = aiEnvSchema.safeParse({
    AI_PROVIDER: process.env.AI_PROVIDER,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL,
    AI_DEFAULT_MAX_TOKENS: process.env.AI_DEFAULT_MAX_TOKENS,
    AI_REQUEST_TIMEOUT_MS: process.env.AI_REQUEST_TIMEOUT_MS,
    AI_MONTHLY_DEFAULT_LIMIT: process.env.AI_MONTHLY_DEFAULT_LIMIT,
  });

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid AI environment configuration:\n${issues}\nSee .env.example for the required variables.`,
    );
  }

  cachedAiEnv = result.data;
  return cachedAiEnv;
}

export function getClientEnv() {
  const result = clientEnvSchema.safeParse({
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  });

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid client environment configuration:\n${issues}`);
  }

  return result.data;
}

/** Test-only helper so unit tests can re-run validation with fresh values. */
export function resetEnvCacheForTesting() {
  cachedServerEnv = null;
  cachedAiEnv = null;
}
