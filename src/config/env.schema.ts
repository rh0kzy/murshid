import { z } from 'zod';

/**
 * Validated environment configuration. Parsed once at startup; the app exits
 * with a readable error if anything is missing or malformed (fail fast).
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // L1: how many proxies/tunnels sit in front of the webhook. 'loopback' is
  // safe locally; use a hop count (e.g. '1'), 'false', or an IP/CIDR behind a
  // real reverse proxy so req.ip is the customer's address.
  TRUST_PROXY: z.string().default('loopback').transform(parseTrustProxy),

  // Webhook hardening (M1): explicit parser limit and Redis-backed throttles.
  WEBHOOK_MAX_BODY_BYTES: z.coerce.number().int().positive().max(2_097_152).default(262_144),
  WEBHOOK_RATE_LIMIT_PER_SOURCE: z.coerce.number().int().positive().default(120),
  WEBHOOK_RATE_LIMIT_PER_TENANT: z.coerce.number().int().positive().default(120),
  WEBHOOK_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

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
  // Required in production (chat + embeddings). Optional in development/tests.
  MISTRAL_API_KEY: z.string().min(1).optional(),
  // Default chat model; a tenant may override it via tenants.reply_config.model.
  MISTRAL_MODEL: z.string().default('mistral-small-latest'),
  EMBEDDING_MODEL: z.string().default('mistral-embed'),
  // Overridable for local mocks/tests.
  MISTRAL_API_BASE_URL: z.string().url().default('https://api.mistral.ai'),
  // Cost estimation only — adjust to the published price of the selected model.
  // Values are USD per 1M tokens; they never affect behavior.
  LLM_INPUT_USD_PER_MTOK: z.coerce.number().nonnegative().default(0.1),
  LLM_OUTPUT_USD_PER_MTOK: z.coerce.number().nonnegative().default(0.3),

  // Admin API key for every route except webhooks and health checks.
  // Required in production (min 32 chars). When unset in development the guard
  // fails closed: admin routes stay inaccessible until a key is configured.
  ADMIN_API_KEY: z.string().min(32).optional(),

  // Meta-style webhook verification. Required for the WhatsApp GET handshake.
  WHATSAPP_VERIFY_TOKEN: z.string().min(1).optional(),

  // --- WhatsApp Cloud API ---
  // HMAC secret used to verify X-Hub-Signature-256 on POST /webhooks/whatsapp.
  // Optional in development (POSTs are rejected while unset), required in production.
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  // Graph API version for outbound calls (do not hardcode versions elsewhere).
  WHATSAPP_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v23.0'),
  // Graph base URL, overridable for local mocks/tests.
  GRAPH_API_BASE_URL: z.string().url().default('https://graph.facebook.com'),
  // AES-256-GCM key (hex or base64, exactly 32 bytes) for channel credentials at rest.
  ENCRYPTION_KEY: z.preprocess(
    (value) => (value === undefined ? '' : value),
    z.string().min(1, 'ENCRYPTION_KEY is required (openssl rand -hex 32)'),
  ),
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
  if (env.NODE_ENV === 'production' && !env.WHATSAPP_APP_SECRET) {
    throw new Error('WHATSAPP_APP_SECRET is required when NODE_ENV=production (webhook signature verification)');
  }
  if (env.NODE_ENV === 'production' && !env.WHATSAPP_VERIFY_TOKEN) {
    throw new Error(
      'WHATSAPP_VERIFY_TOKEN is required when NODE_ENV=production (webhook GET handshake)',
    );
  }
  if (env.NODE_ENV === 'production' && !env.ADMIN_API_KEY) {
    throw new Error(
      'ADMIN_API_KEY is required when NODE_ENV=production (admin route authentication, min 32 chars)',
    );
  }
  if (Buffer.byteLength(decodeEncryptionKey(env.ENCRYPTION_KEY)) !== 32) {
    throw new Error('ENCRYPTION_KEY must decode to exactly 32 bytes (openssl rand -hex 32)');
  }
  return env;
}

function parseTrustProxy(value: string): boolean | number | string {
  const v = value.trim();
  if (v === 'false' || v === '0') return false;
  if (v === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v; // 'loopback', 'linklocal', 'uniquelocal', or an IP/CIDR list
}

/** Accepts hex (64 chars) or base64; returns the raw 32-byte key. */
function decodeEncryptionKey(value: string): Buffer {
  const hex = /^[0-9a-fA-F]{64}$/.test(value) ? Buffer.from(value, 'hex') : null;
  const decoded = hex ?? Buffer.from(value, 'base64');
  if (decoded.length === 0) {
    throw new Error('ENCRYPTION_KEY must be hex (64 chars) or base64 encoding of 32 bytes');
  }
  return decoded;
}
