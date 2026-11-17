import { NextResponse } from 'next/server';
import { assertCsrf, clearSession } from '@/lib/session';

export async function POST(req: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const form = await req.formData();
  try {
    await assertCsrf(String(form.get('csrf') || ''));
  } catch {
    return NextResponse.redirect(new URL(`/${locale}/login?error=csrf`, req.url));
  }
  await clearSession();
  return NextResponse.redirect(new URL(`/${locale}/login`, req.url));
}
