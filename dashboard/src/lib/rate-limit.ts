import 'server-only';

type Entry = { count: number; resetAt: number };
const store = new Map<string, Entry>();

export function checkRateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const e = store.get(key);
  if (!e || e.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  if (e.count >= limit) return { ok: false, retryAfterMs: e.resetAt - now };
  e.count += 1;
  return { ok: true, retryAfterMs: 0 };
}
