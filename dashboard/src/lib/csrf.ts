import 'server-only';
import { assertCsrf, getSession } from './session';

export async function requireAuthCsrf(formData: FormData) {
  const csrf = String(formData.get('csrf') || '');
  await assertCsrf(csrf);
  const s = await getSession();
  if (!s) throw new Error('UNAUTHENTICATED');
  return s;
}

export async function getCsrfToken(): Promise<string> {
  const s = await getSession();
  return s?.csrf ?? '';
}
