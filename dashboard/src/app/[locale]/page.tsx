import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';

export default async function LocaleIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const session = await getSession();
  redirect(`/${locale}/${session ? 'clients' : 'login'}`);
}
