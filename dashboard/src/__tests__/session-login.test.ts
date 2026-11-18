import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const cookieStore = new Map<string, { value: string; opts?: any }>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => cookieStore.get(name),
    set: (name: string, value: string, opts?: any) => { cookieStore.set(name, { value, opts }); },
  }),
}));

const env = {
  BACKEND_URL: 'http://backend.test',
  ADMIN_API_KEY: 'k',
  SESSION_SECRET: 's'.repeat(40),
  OPERATOR_USERNAME: 'admin',
  OPERATOR_PASSWORD_HASH: '',
  NODE_ENV: 'test' as const,
};
vi.mock('@/lib/env', () => ({ getEnv: () => env }));

// mock bcrypt compare
vi.mock('bcryptjs', () => ({ default: { compare: vi.fn(async (pw: string, hash: string) => pw === 'correct' && hash === 'HASH') } }));

// M3: limiter is now async and Redis-backed; unit tests inject a fake Redis
// in redis-rate-limit.test.ts, this suite only checks auth outcomes.
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })) }));

describe('login and session handling', () => {
  beforeEach(() => { cookieStore.clear(); env.OPERATOR_PASSWORD_HASH = 'HASH'; });

  it('creates and reads an authenticated session cookie (httpOnly)', async () => {
    const { createSession, getSession } = await import('@/lib/session');
    await createSession('admin', 'csrf-token');
    const cookie = cookieStore.get('murshid_session');
    expect(cookie).toBeTruthy();
    expect(cookie?.opts?.httpOnly).toBe(true);
    const session = await getSession();
    expect(session?.sub).toBe('admin');
    expect(session?.csrf).toBe('csrf-token');
  });

  it('clears session', async () => {
    const { createSession, clearSession, getSession } = await import('@/lib/session');
    await createSession('admin', 'csrf-token');
    await clearSession();
    expect((await getSession())).toBeNull();
  });

  it('verifies operator credentials', async () => {
    const { verifyOperatorCredentials } = await import('@/lib/auth');
    await expect(verifyOperatorCredentials('admin', 'correct')).resolves.toBe('ok');
    await expect(verifyOperatorCredentials('admin', 'wrong')).resolves.toBe('invalid');
    await expect(verifyOperatorCredentials('other', 'correct')).resolves.toBe('invalid');
  });

  it('rate limits login attempts', async () => {
    const rl = await import('@/lib/rate-limit');
    (rl.checkRateLimit as any).mockResolvedValueOnce({ ok: false, retryAfterMs: 1000 });
    const { verifyOperatorCredentials } = await import('@/lib/auth');
    await expect(verifyOperatorCredentials('admin', 'correct')).resolves.toBe('rate_limited');
  });
});
