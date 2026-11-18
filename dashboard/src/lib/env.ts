import 'server-only';
import { z } from 'zod';

const schema = z.object({
  BACKEND_URL: z.string().url(),
  REDIS_URL: z.string().min(1),
  ADMIN_API_KEY: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  OPERATOR_USERNAME: z.string().min(1),
  OPERATOR_PASSWORD_HASH: z.string().min(20),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

let cached: z.infer<typeof schema> | null = null;

export function getEnv() {
  if (cached) return cached;
  const parsed = schema.safeParse({
    BACKEND_URL: process.env.BACKEND_URL,
    REDIS_URL: process.env.REDIS_URL,
    ADMIN_API_KEY: process.env.ADMIN_API_KEY,
    SESSION_SECRET: process.env.SESSION_SECRET,
    OPERATOR_USERNAME: process.env.OPERATOR_USERNAME,
    OPERATOR_PASSWORD_HASH: process.env.OPERATOR_PASSWORD_HASH,
    NODE_ENV: process.env.NODE_ENV,
  });
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Dashboard configuration error (fail closed): ${issues}`);
  }
  cached = parsed.data;
  return cached;
}
