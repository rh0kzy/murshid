import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { getCsrfToken } from '@/lib/csrf';
import { PageHeader, StatusBadge, PhoneReveal, EmptyState, ErrorState } from '@/components/ui-helpers';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { resumeConversation } from '../../handoffs/actions';

export default async function ConversationDetail({ params }: { params: Promise<{ locale: string; tenantId: string; conversationId: string }> }) {
  const { locale, tenantId, conversationId } = await params;
  const t = await getTranslations({ locale });
  const csrf = await getCsrfToken();
  let data: any = null; let error: string | null = null;
  try { data = await api.get(`/tenants/${tenantId}/conversations/${conversationId}`); } catch (e: any) { if (e?.status === 404) notFound(); error = e instanceof Error ? e.message : 'Failed'; }
  if (error) return <ErrorState message={error} />;
  if (!data) notFound();
  const c = data.conversation;
  const messages = data.messages || [];
  const decisions = data.decisions || [];
  return (
    <div className="space-y-6">
      <PageHeader title={`${t('conversations.detail')} — ${c.id.slice(0,8)}`} actions={c.status === 'handed_off' ? (
        <form action={resumeConversation}><input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="tenantId" value={tenantId} /><input type="hidden" name="conversationId" value={c.id} /><input type="hidden" name="locale" value={locale} /><Button type="submit">{t('common.resume')}</Button></form>
      ) : undefined} />
      <Card><CardHeader><CardTitle>{t('conversations.detail')}</CardTitle></CardHeader><CardContent className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
        <div><div className="text-xs text-muted-foreground">{t('conversations.contact')}</div><PhoneReveal phone={c.channelContactRef} /></div>
        <div><div className="text-xs text-muted-foreground">{t('common.status')}</div><StatusBadge value={c.status} /></div>
        <div><div className="text-xs text-muted-foreground">{t('common.channel')}</div>{c.channel}</div>
        <div><div className="text-xs text-muted-foreground">{t('common.language')}</div>{c.language || '—'}</div>
        <div className="sm:col-span-2 lg:col-span-3"><div className="text-xs text-muted-foreground">{t('conversations.summary')}</div><div className="whitespace-pre-wrap">{c.summary || '—'}</div></div>
      </CardContent></Card>

      <Card><CardHeader><CardTitle>{t('conversations.decisions')}</CardTitle></CardHeader><CardContent>
        {decisions.length === 0 ? <EmptyState message={t('common.empty')} /> : (
          <Table><TableHeader><TableRow><TableHead>{t('common.date')}</TableHead><TableHead>Kind</TableHead><TableHead>{t('handoffs.reason')}</TableHead><TableHead>{t('conversations.verifier')}</TableHead><TableHead>Stored in</TableHead></TableRow></TableHeader>
            <TableBody>{decisions.map((d: any, i: number) => (
              <TableRow key={i}><TableCell className="whitespace-nowrap">{d.at ? new Date(d.at).toLocaleString(locale) : '—'}</TableCell><TableCell><StatusBadge value={d.kind} /></TableCell><TableCell>{d.reason || '—'}</TableCell><TableCell className="text-xs">{d.verifier ? `${d.verifier.outcome}${d.verifier.detail ? `: ${d.verifier.detail}` : ''}` : '—'}</TableCell><TableCell className="text-xs font-mono">{d.storedIn || '—'}</TableCell></TableRow>
            ))}</TableBody></Table>
        )}
      </CardContent></Card>

      <Card><CardHeader><CardTitle>{t('conversations.transcript')}</CardTitle></CardHeader><CardContent>
        {messages.length === 0 ? <EmptyState message={t('common.empty')} /> : (
          <Table><TableHeader><TableRow><TableHead>{t('common.date')}</TableHead><TableHead>{t('conversations.direction')}</TableHead><TableHead>{t('conversations.type')}</TableHead><TableHead>{t('common.language')}</TableHead><TableHead>{t('conversations.delivery')}</TableHead><TableHead>{t('conversations.messages')}</TableHead></TableRow></TableHeader>
            <TableBody>{messages.map((m: any) => (
              <TableRow key={m.id}><TableCell className="whitespace-nowrap">{new Date(m.createdAt).toLocaleString(locale)}</TableCell><TableCell>{m.direction}</TableCell><TableCell>{m.type}</TableCell><TableCell>{m.language || '—'}</TableCell><TableCell><div className="flex flex-col gap-1"><StatusBadge value={m.deliveryStatus} />{m.failureReason && <span className="text-xs text-muted-foreground">{m.failureReason}</span>}</div></TableCell><TableCell className="max-w-xl whitespace-pre-wrap text-sm">{m.body || <span className="text-muted-foreground">{t('conversations.noBody')}</span>}</TableCell></TableRow>
            ))}</TableBody></Table>
        )}
      </CardContent></Card>
    </div>
  );
}
