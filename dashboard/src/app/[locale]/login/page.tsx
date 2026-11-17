import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { getEnvSafe } from '@/lib/env-safe';
import { LoginForm } from './login-form';

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const session = await getSession();
  if (session) redirect(`/${locale}/clients`);
  const configOk = getEnvSafe().ok;
  return <LoginForm locale={locale} error={sp.error} configOk={configOk} />;
}
