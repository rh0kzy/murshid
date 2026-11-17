import 'server-only';
import { getEnv } from './env';

export class BackendError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
    this.name = 'BackendError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const env = getEnv();
  const url = `${env.BACKEND_URL.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-admin-api-key': env.ADMIN_API_KEY,
      ...(init.headers || {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    let body: unknown = undefined;
    try { body = await res.json(); } catch { try { body = await res.text(); } catch { body = undefined; } }
    throw new BackendError(res.status, `Backend ${res.status} ${path}`, body);
  }
  const text = await res.text();
  if (!text) return undefined as T;
  try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
