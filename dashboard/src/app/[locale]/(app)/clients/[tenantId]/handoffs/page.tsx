import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { getCsrfToken } from '@/lib/csrf';
import { PageHeader, EmptyState, ErrorState, StatusBadge } from '@/components/ui-helpers';
import { Poll } from '@/components/poll';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { closeHandoff, resumeConversation } from './actions';

export default async function HandoffsPage({ params, searchParams }: { params: Promise<{ locale: string; tenantId: string }>; searchParams: Promise<{ status?: string }> }) {
  const { locale, tenantId } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale });
  const csrf = await getCsrfToken();
  let items: any[] = []; let error: string | null = null;
  try { items = await api.get(`/tenants/${tenantId}/handoffs${sp.status ? `?status=${sp.status}` : ''}`); } catch (e) { error = e instanceof Error ? e.message : 'Failed'; }
  return (
    <div>
      <Poll intervalMs={15000} />
      <PageHeader title={t('handoffs.title')} />
      <form className="mb-4" method="GET"><select name="status" defaultValue={sp.status || ''} className="border rounded px-2 py-1 text-sm bg-background"><option value="">{t('common.status')}</option>{['open','acknowledged','resolved'].map(s=><option key={s} value={s}>{t(`status.${s}` as any, {default: s})}</option>)}</select> <button className="border rounded px-3 py-1 text-sm">{t('common.filters')}</button></form>
      {error ? <ErrorState message={error} /> : items.length === 0 ? <EmptyState message={t('handoffs.empty')} /> : (
        <Card><CardContent className="p-0 overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>{t('common.status')}</TableHead><TableHead>{t('handoffs.reason')}</TableHead><TableHead>{t('handoffs.conversation')}</TableHead><TableHead>{t('handoffs.lead')}</TableHead><TableHead>{t('handoffs.opened')}</TableHead><TableHead>{t('common.actions')}</TableHead></TableRow></TableHeader>
          <TableBody>{items.map((h) => (
            <TableRow key={h.id}>
              <TableCell><StatusBadge value={h.status} /></TableCell>
              <TableCell className="font-mono text-xs">{h.reason}</TableCell>
              <TableCell><Link className="underline" href={`/${locale}/clients/${tenantId}/conversations/${h.conversationId}`}>{h.conversationId?.slice(0, 8)}…</Link></TableCell>
              <TableCell>{h.leadId ? <Link className="underline" href={`/${locale}/clients/${tenantId}/leads/${h.leadId}`}>{h.leadId.slice(0,8)}…</Link> : '—'}</TableCell>
              <TableCell className="whitespace-nowrap">{h.createdAt ? new Date(h.createdAt).toLocaleString(locale) : '—'}</TableCell>
              <TableCell className="flex gap-2">
                {h.status !== 'resolved' && <form action={closeHandoff}><input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="tenantId" value={tenantId} /><input type="hidden" name="handoffId" value={h.id} /><input type="hidden" name="locale" value={locale} /><Button size="sm" variant="outline" type="submit">{t('handoffs.close')}</Button></form>}
                <form action={resumeConversation}><input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="tenantId" value={tenantId} /><input type="hidden" name="conversationId" value={h.conversationId} /><input type="hidden" name="locale" value={locale} /><Button size="sm" type="submit">{t('handoffs.resume')}</Button></form>
              </TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></CardContent></Card>
      )}
    </div>
  );
}
