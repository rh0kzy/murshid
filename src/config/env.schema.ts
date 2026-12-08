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

  // Chat and embedding providers are selected independently. LLM_PROVIDER is
  // kept as a legacy alias for CHAT_PROVIDER (resolved in parseEnv).
  LLM_PROVIDER: z.enum(['mistral', 'openai-compatible', 'ollama']).default('mistral'),
  CHAT_PROVIDER: z.enum(['mistral', 'openai-compatible', 'ollama']).optional(),
  /** Optional secondary chat provider, used only after a transient primary failure. */
  CHAT_FALLBACK_PROVIDER: z.enum(['mistral', 'openai-compatible', 'ollama']).optional(),
  /** Model for the fallback provider (defaults to that provider's configured model). */
  CHAT_FALLBACK_MODEL: z.string().optional(),
  EMBEDDING_PROVIDER: z.enum(['mistral', 'ollama']).default('mistral'),

  // --- Mistral (chat + embeddings) ---
  MISTRAL_API_KEY: z.string().min(1).optional(),
  MISTRAL_MODEL: z.string().default('mistral-small-latest'),
  EMBEDDING_MODEL: z.string().default('mistral-embed'),
  MISTRAL_API_BASE_URL: z.string().url().default('https://api.mistral.ai'),

  // --- Generic OpenAI-compatible chat ---
  // Any endpoint speaking /v1/chat/completions works: Gemini, Groq, Cerebras,
  // GitHub Models, OpenRouter, or a local Ollama model served under /v1.
  OPENAI_COMPATIBLE_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  OPENAI_COMPATIBLE_API_KEY: z.string().min(1).optional(),
  OPENAI_COMPATIBLE_MODEL: z.string().default('gpt-4o-mini'),

  // --- Local Ollama (chat via OpenAI-compatible /v1, embeddings via /api/embed) ---
  OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
  OLLAMA_CHAT_MODEL: z.string().default('llama3.2'),
  OLLAMA_EMBEDDING_MODEL: z.string().default('mxbai-embed-large'),
  // Must equal the pgvector column size (vector(1024)); verified at startup and first use.
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1024),

  // --- Data protection ---
  // may-train-on-prompts providers are restricted to the demo tenant unless
  // the loud override below is explicitly enabled by the operator.
  MISTRAL_DATA_POLICY: z.enum(['private', 'may-train-on-prompts']).default('private'),
  OPENAI_COMPATIBLE_DATA_POLICY: z
    .enum(['private', 'may-train-on-prompts'])
    .default('may-train-on-prompts'),
  OLLAMA_DATA_POLICY: z.enum(['private', 'may-train-on-prompts']).default('private'),
  ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  // --- Structured output & pricing (configuration, not code) ---
  // Comma-separated provider names with a reliable JSON mode. Others use a
  // strict prompt + extract/validate + one retry (see llm/structured-output.ts).
  LLM_JSON_MODE_PROVIDERS: z.string().default('mistral'),
  // Comma-separated provider names with native JSON-schema structured output
  // (verified live on Gemini's OpenAI-compatible endpoint). Empty = disabled.
  LLM_JSON_SCHEMA_PROVIDERS: z.string().default(''),
  // Output budgets for the two LLM steps. Reasoning tokens count against these
  // on Gemini 3.x, so the generation budget must leave room for the reply.
  LLM_UNDERSTANDING_MAX_TOKENS: z.coerce.number().int().positive().max(8_192).default(800),
  LLM_GENERATION_MAX_TOKENS: z.coerce.number().int().positive().max(8_192).default(1_500),
  // OpenAI-compatible reasoning effort (Gemini maps it to thinking_level).
  LLM_REASONING_EFFORT: z.enum(['minimal', 'low', 'medium', 'high']).optional(),

  // --- OpenAI-compatible HTTP retry policy (429/5xx/network) ---
  LLM_HTTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(4),
  LLM_RETRY_BASE_DELAY_MS: z.coerce.number().int().nonnegative().max(60_000).default(500),
  LLM_RETRY_MAX_DELAY_MS: z.coerce.number().int().nonnegative().max(120_000).default(8_000),

  // --- Opt-in raw-capture for diagnosing real provider failures ---
  // Never active for real tenants: enforced at the capture call site.
  LLM_DEBUG_CAPTURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  LLM_DEBUG_CAPTURE_DIR: z.string().default('.murshid-debug'),
  LLM_DEBUG_CAPTURE_MAX_CHARS: z.coerce.number().int().positive().max(200_000).default(20_000),
  LLM_DEBUG_RUN_ID: z.string().optional(),
  // JSON object: { "model": { "input": usdPerMillion, "output": usdPerMillion } }.
  // An empty table means every provider is treated as free (cost = 0).
  LLM_PRICE_TABLE_JSON: z.string().default('{}'),
  // Legacy scalar fallback when a model is absent from the price table.
  // Zero by default so free/local providers are metered at $0 until priced.
  LLM_INPUT_USD_PER_MTOK: z.coerce.number().nonnegative().default(0),
  LLM_OUTPUT_USD_PER_MTOK: z.coerce.number().nonnegative().default(0),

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
  // CHAT_PROVIDER wins; LLM_PROVIDER is the legacy alias used by older .env files.
  env.CHAT_PROVIDER = (cleaned['CHAT_PROVIDER'] || env.LLM_PROVIDER) as Env['CHAT_PROVIDER'];
  try {
    const table: unknown = JSON.parse(env.LLM_PRICE_TABLE_JSON);
    if (table === null || typeof table !== 'object' || Array.isArray(table)) {
      throw new Error('expected a JSON object');
    }
  } catch (error) {
    throw new Error(`LLM_PRICE_TABLE_JSON must be a JSON object: ${String((error as Error).message)}`);
  }
  if (env.NODE_ENV === 'production' && env.CHAT_PROVIDER === 'mistral' && !env.MISTRAL_API_KEY) {
    throw new Error('MISTRAL_API_KEY is required when NODE_ENV=production (see .env.example)');
  }
  if (
    env.NODE_ENV === 'production' &&
    env.CHAT_PROVIDER === 'openai-compatible' &&
    !env.OPENAI_COMPATIBLE_API_KEY
  ) {
    throw new Error(
      'OPENAI_COMPATIBLE_API_KEY is required when NODE_ENV=production and CHAT_PROVIDER=openai-compatible',
    );
  }
  if (
    env.NODE_ENV === 'production' &&
    env.EMBEDDING_PROVIDER === 'mistral' &&
    !env.MISTRAL_API_KEY
  ) {
    throw new Error(
      'MISTRAL_API_KEY is required when NODE_ENV=production and EMBEDDING_PROVIDER=mistral',
    );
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
