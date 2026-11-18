import { createRateLimiter } from '../lib/rate-limit';

describe('Redis login rate limiter', () => {
  it('allows attempts below the limit', async () => {
    const redis = { eval: vi.fn().mockResolvedValue([1, 0]) };
    const check = createRateLimiter(redis as never);
    await expect(check('login:admin:1.2.3.4', 5, 600_000)).resolves.toEqual({ ok: true, retryAfterMs: 0 });
  });

  it('rejects attempts above the limit', async () => {
    const redis = { eval: vi.fn().mockResolvedValue([0, 42_000]) };
    const check = createRateLimiter(redis as never);
    await expect(check('login:admin:1.2.3.4', 5, 600_000)).resolves.toEqual({ ok: false, retryAfterMs: 42_000 });
  });

  it('fails open when Redis is down so operators are not locked out', async () => {
    const redis = { eval: vi.fn().mockRejectedValue(new Error('down')) };
    const check = createRateLimiter(redis as never);
    await expect(check('login:admin:1.2.3.4', 5, 600_000)).resolves.toEqual({ ok: true, retryAfterMs: 0 });
  });
});
