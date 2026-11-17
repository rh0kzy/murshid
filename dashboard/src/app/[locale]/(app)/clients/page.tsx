import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { PageHeader, EmptyState, ErrorState } from '@/components/ui-helpers';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Tenant = { id: string; slug: string; name: string; languages: string[]; timezone: string; updatedAt: string };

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
                  <TableCell className="font-medium"><Link href={`/${locale}/clients/${ten.id}`} className="hover:underline">{ten.name}</Link></TableCell>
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
