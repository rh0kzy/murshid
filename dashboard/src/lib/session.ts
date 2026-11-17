import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { getEnv } from './env';

const COOKIE = 'murshid_session';
const MAX_AGE = 60 * 60 * 8; // 8h

type Session = { sub: string; csrf: string; expAt: number };

function key() {
  return new Uint8Array(Buffer.from(getEnv().SESSION_SECRET, 'utf8'));
}

export async function createSession(username: string, csrf: string) {
  const token = await new SignJWT({ sub: username, csrf })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: getEnv().NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    if (typeof payload.sub !== 'string' || typeof payload.csrf !== 'string') return null;
    return { sub: payload.sub, csrf: payload.csrf, expAt: (payload.exp as number) ?? 0 };
  } catch {
    return null;
  }
}

export async function clearSession() {
  const jar = await cookies();
  jar.set(COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: getEnv().NODE_ENV === 'production', path: '/', maxAge: 0 });
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Error('UNAUTHENTICATED');
  return s;
}

export function generateCsrf(): string {
  return crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
}

export async function assertCsrf(token: string | null | undefined) {
  const s = await getSession();
  if (!s || !token || token !== s.csrf) throw new Error('CSRF');
}
