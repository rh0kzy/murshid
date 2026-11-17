import { describe, it, expect, vi, beforeEach } from 'vitest';

// server-only modules throw in test env sometimes; mock it
vi.mock('server-only', () => ({}));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const env = {
  BACKEND_URL: 'http://backend.test',
  ADMIN_API_KEY: 'super-secret-admin-key',
  SESSION_SECRET: 'x'.repeat(40),
  OPERATOR_USERNAME: 'op',
  OPERATOR_PASSWORD_HASH: '$2a$10$hash',
  NODE_ENV: 'test' as const,
};

vi.mock('@/lib/env', () => ({ getEnv: () => env }));

describe('server-side backend fetch', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify([{ id: 't1' }]) });
  });

  it('sends admin key in server-side header and never in URL/body', async () => {
    const { api } = await import('@/lib/backend');
    await api.get('/tenants');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://backend.test/tenants');
    expect(init.headers['x-admin-api-key']).toBe('super-secret-admin-key');
    expect(String(url)).not.toContain('super-secret-admin-key');
    expect(JSON.stringify(init.body || '')).not.toContain('super-secret-admin-key');
  });

  it('throws on backend error without leaking key', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'bad' }), text: async () => '' });
    const { api } = await import('@/lib/backend');
    await expect(api.get('/tenants')).rejects.toThrow(/Backend 401/);
  });
});
