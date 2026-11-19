import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { PageHeader, EmptyState, ErrorState } from '@/components/ui-helpers';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Tenant = { id: string; slug: string; name: string; languages: string[]; timezone: string; isDemo?: boolean; updatedAt: string };

// Small, honest label: fake data must never be mistaken for real results.
function DemoDataBadge({ label }: { label: string }) {
  return <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">{label}</span>;
}

export default async function ClientsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  let tenants: Tenant[] = [];
  let error: string | null = null;
  try {
    tenants = await api.get<Tenant[]>('/tenants');
  } catch (e) {
    error = e instanceof Error ? e.message : 'Failed to load';
  }
  return (
    <div>
      <PageHeader title={t('clients.title')} />
      {error ? <ErrorState message={error} /> : tenants.length === 0 ? <EmptyState message={t('clients.empty')} /> : (
        <Card><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>{t('clients.title')}</TableHead>
              <TableHead>{t('clients.slug')}</TableHead>
              <TableHead>{t('clients.timezone')}</TableHead>
              <TableHead>{t('clients.languages')}</TableHead>
              <TableHead>{t('clients.updated')}</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {tenants.map((ten) => (
                <TableRow key={ten.id}>
                  <TableCell className="font-medium"><Link href={`/${locale}/clients/${ten.id}`} className="hover:underline">{ten.name}</Link>{ten.isDemo && <span className="ms-2"><DemoDataBadge label={t('common.demoData')} /></span>}</TableCell>
                  <TableCell className="font-mono text-xs">{ten.slug}</TableCell>
                  <TableCell>{ten.timezone}</TableCell>
                  <TableCell>{Array.isArray(ten.languages) ? ten.languages.join(', ') : '—'}</TableCell>
                  <TableCell>{ten.updatedAt ? new Date(ten.updatedAt).toLocaleString(locale) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
    </div>
  );
}
