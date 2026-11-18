'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { verifyOperatorCredentials } from '@/lib/auth';
import { createSession, generateCsrf } from '@/lib/session';
import { getEnvSafe } from '@/lib/env-safe';

export async function loginAction(formData: FormData) {
  const locale = String(formData.get('locale') || 'en');
  if (!getEnvSafe().ok) redirect(`/${locale}/login?error=required`);
  const username = String(formData.get('username') || '');
  const password = String(formData.get('password') || '');
  const headerList = await headers();
  const clientIp = (headerList.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || 'unknown';
  const result = await verifyOperatorCredentials(username, password, clientIp);
  if (result === 'rate_limited') redirect(`/${locale}/login?error=rateLimited`);
  if (result !== 'ok') redirect(`/${locale}/login?error=invalid`);
  await createSession(username, generateCsrf());
  redirect(`/${locale}/clients`);
}
