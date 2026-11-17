import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { PageHeader, EmptyState, ErrorState, StatusBadge, PhoneReveal } from '@/components/ui-helpers';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

function q(params: Record<string, string | undefined>) { const sp = new URLSearchParams(); for (const [k,v] of Object.entries(params)) if (v) sp.set(k,v); const s=sp.toString(); return s?`?${s}`:''; }
export default async function ConversationsPage({ params, searchParams }: { params: Promise<{ locale: string; tenantId: string }>; searchParams: Promise<Record<string,string|undefined>> }) {
  const { locale, tenantId } = await params; const sp = await searchParams; const t = await getTranslations({ locale });
  let data: any = null; let error: string | null = null;
  try { data = await api.get(`/tenants/${tenantId}/conversations${q({ status: sp.status, channel: sp.channel, language: sp.language, q: sp.q })}`); } catch (e) { error = e instanceof Error ? e.message : 'Failed'; }
  const items = data?.items || [];
  return (
    <div>
      <PageHeader title={t('conversations.title')} description={data ? `${t('common.total')}: ${data.total}` : undefined} />
      <form className="mb-4 flex flex-wrap gap-2 items-end" method="GET">
        <select name="status" defaultValue={sp.status||''} className="border rounded px-2 py-1 text-sm bg-background"><option value="">{t('common.status')}</option>{['open','waiting_human','handed_off','closed'].map(s=><option key={s} value={s}>{t(`status.${s}` as any)}</option>)}</select>
        <input name="q" defaultValue={sp.q||''} placeholder={t('common.search')} className="border rounded px-2 py-1 text-sm bg-background" />
        <button className="border rounded px-3 py-1 text-sm bg-primary text-primary-foreground">{t('common.filters')}</button>
      </form>
      {error ? <ErrorState message={error} /> : items.length === 0 ? <EmptyState message={t('conversations.empty')} /> : (
        <Card><CardContent className="p-0 overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>{t('conversations.contact')}</TableHead><TableHead>{t('common.channel')}</TableHead><TableHead>{t('common.status')}</TableHead><TableHead>{t('common.language')}</TableHead><TableHead>{t('conversations.lastMessage')}</TableHead><TableHead>{t('conversations.updated')}</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>{items.map((c: any) => (
            <TableRow key={c.id}>
              <TableCell><PhoneReveal phone={c.channelContactRef} /></TableCell>
              <TableCell>{c.channel}</TableCell>
              <TableCell><StatusBadge value={c.status} /></TableCell>
              <TableCell>{c.language || '—'}</TableCell>
              <TableCell className="max-w-xs truncate text-sm">{c.lastMessage?.body || <span className="text-muted-foreground">{t('conversations.noBody')}</span>}</TableCell>
              <TableCell className="whitespace-nowrap">{c.updatedAt ? new Date(c.updatedAt).toLocaleString(locale) : '—'}</TableCell>
              <TableCell><Link className="underline text-sm" href={`/${locale}/clients/${tenantId}/conversations/${c.id}`}>{t('common.view')}</Link></TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></CardContent></Card>
      )}
    </div>
  );
}
