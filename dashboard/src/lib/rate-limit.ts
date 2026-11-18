import 'server-only';
import Redis from 'ioredis';
import { getEnv } from './env';

const LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
if current > tonumber(ARGV[1]) then
  local ttl = redis.call('PTTL', KEYS[1])
  return {0, ttl > 0 and ttl or 0}
end
return {1, 0}
`;

export type RateLimiter = (
  key: string,
  limit: number,
  windowMs: number,
) => Promise<{ ok: boolean; retryAfterMs: number }>;

/** M3: injectable so tests can supply a fake Redis without a live server. */
export function createRateLimiter(redis: { eval: (...args: unknown[]) => Promise<unknown> }): RateLimiter {
  return async (key, limit, windowMs) => {
    try {
      const result = (await redis.eval(LUA, 1, key, String(limit), String(windowMs))) as unknown;
      if (!Array.isArray(result) || result.length < 2) throw new Error('bad limiter response');
      return { ok: Number(result[0]) === 1, retryAfterMs: Math.max(0, Number(result[1]) || 0) };
    } catch {
      // Availability over strictness: a Redis outage must not lock out the
      // only operator. Monitoring should alert on this condition.
      return { ok: true, retryAfterMs: 0 };
    }
  };
}

let limiter: RateLimiter | undefined;

export async function checkRateLimit(key: string, limit: number, windowMs: number) {
  if (!limiter) {
    limiter = createRateLimiter(new Redis(getEnv().REDIS_URL, { maxRetriesPerRequest: 1 }) as never);
  }
  return limiter(key, limit, windowMs);
}
