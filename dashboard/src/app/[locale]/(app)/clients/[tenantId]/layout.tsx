import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { notFound } from 'next/navigation';

export default async function TenantLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string; tenantId: string }>;
}) {
  const { locale, tenantId } = await params;
  const t = await getTranslations({ locale });
  let tenant: { id: string; name: string; isDemo?: boolean } | null = null;
  try {
    tenant = await api.get(`/tenants/${tenantId}`);
  } catch {
    tenant = null;
  }
  if (!tenant) notFound();
  const base = `/${locale}/clients/${tenantId}`;
  const links = [
    [base, t('nav.overview')],
    [`${base}/leads`, t('nav.leads')],
    [`${base}/handoffs`, t('nav.handoffs')],
    [`${base}/conversations`, t('nav.conversations')],
    [`${base}/usage`, t('nav.usage')],
    [`${base}/listings`, t('nav.listings')],
    [`${base}/settings`, t('nav.settings')],
    [`${base}/privacy`, t('nav.privacy')],
  ] as const;
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2">
        <div className="text-sm text-muted-foreground"><Link href={`/${locale}/clients`} className="hover:underline">{t('nav.clients')}</Link> / <span className="text-foreground">{tenant.name}</span>{tenant.isDemo && <span className="ms-2 inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">{t('common.demoData')}</span>}</div>
        <nav className="flex flex-wrap gap-1 border-b pb-2">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="text-sm px-3 py-1.5 rounded hover:bg-accent">{label}</Link>
          ))}
        </nav>
      </div>
      {children}
    </div>
  );
}
