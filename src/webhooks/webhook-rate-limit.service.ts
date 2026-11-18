import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { logger } from '../common/logger';
import { REDIS_CONNECTION } from '../queue/inbound-queue.producer';

const SLIDING_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
if current > tonumber(ARGV[1]) then
  local ttl = redis.call('PTTL', KEYS[1])
  return {0, ttl > 0 and ttl or 0}
end
return {1, 0}
`;

/**
 * Redis-backed fixed-window counter for webhook floods. Fails OPEN on Redis
 * errors: dropping all customer messages because Redis is down is worse than
 * temporarily losing throttling. The failure is logged for monitoring.
 */
@Injectable()
export class WebhookRateLimitService {
  constructor(@Inject(REDIS_CONNECTION) private readonly redis: Redis) {}

  async check(key: string, limit: number, windowMs: number): Promise<{ ok: boolean; retryAfterMs: number }> {
    try {
      const result = (await this.redis.eval(
        SLIDING_WINDOW_LUA,
        1,
        key,
        String(limit),
        String(windowMs),
      )) as unknown;
      if (!Array.isArray(result) || result.length < 2) {
        throw new Error('unexpected rate-limit response');
      }
      return { ok: Number(result[0]) === 1, retryAfterMs: Math.max(0, Number(result[1]) || 0) };
    } catch (error) {
      logger.warn({ msg: 'webhook rate limiter unavailable (failing open)', reason: String((error as Error).message).slice(0, 120) });
      return { ok: true, retryAfterMs: 0 };
    }
  }
}
