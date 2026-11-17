import { z } from 'zod';

/**
 * Validated environment configuration. Parsed once at startup; the app exits
 * with a readable error if anything is missing or malformed (fail fast).
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DATABASE_URL: z.preprocess(
    (value) => (value === undefined ? '' : value),
    z.string().min(1, 'DATABASE_URL is required (postgresql://user:pass@host:5432/db)'),
  ),
  REDIS_URL: z.preprocess(
    (value) => (value === undefined ? '' : value),
    z.string().min(1, 'REDIS_URL is required (redis://host:6379)'),
  ),

  // LLM provider selection. Only 'mistral' exists today; the interface makes it swappable.
  LLM_PROVIDER: z.enum(['mistral']).default('mistral'),
  // Required in production. Optional in development because every LLM call site is a stub.
  MISTRAL_API_KEY: z.string().min(1).optional(),
  MISTRAL_MODEL: z.string().default('mistral-small-latest'),
  EMBEDDING_MODEL: z.string().default('mistral-embed'),

  // Meta-style webhook verification. Optional until WhatsApp is actually wired.
  WHATSAPP_VERIFY_TOKEN: z.string().min(1).optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  // Treat empty strings as unset (e.g. `MISTRAL_API_KEY=` in .env).
  const cleaned = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== undefined && value !== ''),
  );
  const parsed = EnvSchema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  const env = parsed.data;
  if (env.NODE_ENV === 'production' && !env.MISTRAL_API_KEY) {
    throw new Error('MISTRAL_API_KEY is required when NODE_ENV=production (see .env.example)');
  }
  return env;
}
