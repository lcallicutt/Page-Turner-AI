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

/**
 * Commerce configuration. Lazily validated like the AI schema so builds,
 * tests, and non-commerce pages never require Whop credentials — the app
 * runs fine with commerce unconfigured; commerce features fail gracefully
 * (CommerceError "not-configured") instead of crashing anything public.
 *
 * COMMERCE_PROVIDER "mock" powers tests and local development.
 * WHOP_ENVIRONMENT selects sandbox vs production; the two must use
 * separate companies, API keys, and webhook secrets (docs/whop-sandbox.md).
 * Whop credentials are only mandatory when the real provider is selected
 * AND a commerce operation actually runs.
 */
const commerceEnvSchema = z.object({
  COMMERCE_PROVIDER: z.enum(["whop", "mock"]).default("whop"),
  WHOP_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  WHOP_API_KEY: z.string().optional(),
  WHOP_COMPANY_ID: z.string().optional(),
  WHOP_WEBHOOK_SECRET: z.string().optional(),
  /** The Whop product id (`prod_…`) that maps to founder_bundle. */
  WHOP_FOUNDER_PRODUCT_ID: z.string().optional(),
  /** Optional Whop plan id (`plan_…`) when mapping should also pin the plan. */
  WHOP_FOUNDER_PLAN_ID: z.string().optional(),
  /** Optional API base override; WHOP_ENVIRONMENT picks the default. */
  WHOP_BASE_URL: z.string().url().optional(),
  /**
   * Monthly AI generations the founder_access entitlement carries. No
   * default on purpose: the business number is configured, not invented.
   * Unset means the entitlement adds no allowance and the existing
   * AI_MONTHLY_DEFAULT_LIMIT continues to apply.
   */
  FOUNDER_MONTHLY_AI_ALLOWANCE: z.coerce.number().int().min(0).optional(),
  /**
   * Entitlement gating switch. "off" (default) preserves current behavior
   * for existing/dev/test users; "on" makes paid features require an
   * entitlement. This is the explicit, non-production-default bypass —
   * flipping it on is a deliberate launch step (docs/entitlements.md).
   */
  COMMERCE_GATING: z.enum(["off", "on"]).default("off"),
  /**
   * Comma-separated Clerk user ids with admin access to the commerce
   * dashboard. Server-side only; empty means no admins exist.
   */
  ADMIN_CLERK_USER_IDS: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type AiEnv = z.infer<typeof aiEnvSchema>;
export type CommerceEnv = z.infer<typeof commerceEnvSchema>;

let cachedServerEnv: ServerEnv | null = null;
let cachedAiEnv: AiEnv | null = null;
let cachedCommerceEnv: CommerceEnv | null = null;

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

/**
 * Parse and cache commerce environment variables. Never echoes values.
 * Absent Whop credentials are NOT an error here — operations that need
 * them fail with a typed "not-configured" error at call time instead.
 */
export function getCommerceEnv(): CommerceEnv {
  if (cachedCommerceEnv) return cachedCommerceEnv;

  const result = commerceEnvSchema.safeParse({
    COMMERCE_PROVIDER: process.env.COMMERCE_PROVIDER,
    WHOP_ENVIRONMENT: process.env.WHOP_ENVIRONMENT,
    WHOP_API_KEY: process.env.WHOP_API_KEY,
    WHOP_COMPANY_ID: process.env.WHOP_COMPANY_ID,
    WHOP_WEBHOOK_SECRET: process.env.WHOP_WEBHOOK_SECRET,
    WHOP_FOUNDER_PRODUCT_ID: process.env.WHOP_FOUNDER_PRODUCT_ID,
    WHOP_FOUNDER_PLAN_ID: process.env.WHOP_FOUNDER_PLAN_ID,
    WHOP_BASE_URL: process.env.WHOP_BASE_URL,
    FOUNDER_MONTHLY_AI_ALLOWANCE: process.env.FOUNDER_MONTHLY_AI_ALLOWANCE,
    COMMERCE_GATING: process.env.COMMERCE_GATING,
    ADMIN_CLERK_USER_IDS: process.env.ADMIN_CLERK_USER_IDS,
  });

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid commerce environment configuration:\n${issues}\nSee .env.example for the required variables.`,
    );
  }

  cachedCommerceEnv = result.data;
  return cachedCommerceEnv;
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
  cachedCommerceEnv = null;
}
