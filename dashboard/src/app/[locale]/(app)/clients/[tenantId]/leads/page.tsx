import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { PageHeader, EmptyState, ErrorState, StatusBadge, PhoneReveal } from '@/components/ui-helpers';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Lead = { id: string; phone?: string; status: string; score: string; intent?: string; area?: string; bedrooms?: number; budgetMax?: string | number; currency?: string; timeline?: string; language?: string; updatedAt?: string; scoreReasons?: any };
function q(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString(); return s ? `?${s}` : '';
}
export default async function LeadsPage({ params, searchParams }: { params: Promise<{ locale: string; tenantId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale, tenantId } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale });
  let leads: Lead[] = []; let error: string | null = null;
  try { leads = await api.get(`/tenants/${tenantId}/leads${q({ status: sp.status, score: sp.score, language: sp.language, from: sp.from, to: sp.to })}`); } catch (e) { error = e instanceof Error ? e.message : 'Failed'; }
  const base = `/${locale}/clients/${tenantId}/leads`;
  return (
    <div>
      <PageHeader title={t('leads.title')} />
      <form className="mb-4 flex flex-wrap gap-2 items-end" action={base} method="GET">
        <select name="status" defaultValue={sp.status || ''} className="border rounded px-2 py-1 text-sm bg-background"><option value="">{t('common.status')}</option>{['new','contacted','viewing_booked','won','lost','spam'].map(s=><option key={s} value={s}>{t(`status.${s}` as any)}</option>)}</select>
        <select name="score" defaultValue={sp.score || ''} className="border rounded px-2 py-1 text-sm bg-background"><option value="">{t('common.score')}</option>{['hot','warm','cold'].map(s=><option key={s} value={s}>{t(`status.${s}` as any)}</option>)}</select>
        <input name="language" defaultValue={sp.language || ''} placeholder={t('common.language')} className="border rounded px-2 py-1 text-sm bg-background" />
        <button className="border rounded px-3 py-1 text-sm bg-primary text-primary-foreground">{t('common.filters')}</button>
      </form>
      {error ? <ErrorState message={error} /> : leads.length === 0 ? <EmptyState message={t('leads.empty')} /> : (
        <Card><CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>{t('leads.contact')}</TableHead><TableHead>{t('common.score')}</TableHead><TableHead>{t('common.status')}</TableHead><TableHead>{t('leads.intent')}</TableHead><TableHead>{t('leads.area')}</TableHead><TableHead>{t('leads.budget')}</TableHead><TableHead>{t('leads.timeline')}</TableHead><TableHead>{t('leads.updated')}</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>{leads.map((l) => (
              <TableRow key={l.id}>
                <TableCell><PhoneReveal phone={l.phone} /></TableCell>
                <TableCell><StatusBadge value={l.score} /></TableCell>
                <TableCell><StatusBadge value={l.status} /></TableCell>
                <TableCell>{l.intent || '—'}</TableCell>
                <TableCell>{l.area || '—'}</TableCell>
                <TableCell>{l.budgetMax ? `${l.currency || 'AED'} ${Number(l.budgetMax).toLocaleString(locale)}` : '—'}</TableCell>
                <TableCell>{l.timeline || '—'}</TableCell>
                <TableCell>{l.updatedAt ? new Date(l.updatedAt).toLocaleString(locale) : '—'}</TableCell>
                <TableCell><Link href={`${base}/${l.id}`} className="text-sm underline">{t('common.view')}</Link></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </CardContent></Card>
      )}
    </div>
  );
}
