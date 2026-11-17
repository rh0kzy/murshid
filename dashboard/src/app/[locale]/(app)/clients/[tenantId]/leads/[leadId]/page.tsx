import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { getCsrfToken } from '@/lib/csrf';
import { PageHeader, StatusBadge, PhoneReveal, EmptyState, ErrorState } from '@/components/ui-helpers';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { updateLeadStatus, addLeadNote } from './actions';

export default async function LeadDetail({ params }: { params: Promise<{ locale: string; tenantId: string; leadId: string }> }) {
  const { locale, tenantId, leadId } = await params;
  const t = await getTranslations({ locale });
  const csrf = await getCsrfToken();
  let data: any = null; let error: string | null = null;
  try { data = await api.get(`/tenants/${tenantId}/leads/${leadId}`); } catch (e) { error = e instanceof Error ? e.message : 'Failed'; }
  if (error) return <ErrorState message={error} />;
  if (!data || data.error === 'not_found') notFound();
  const lead = data.lead;
  const notes = data.notes || [];
  const timeline = data.timeline || [];
  return (
    <div className="space-y-6">
      <PageHeader title={`${t('leads.detail')} — ${lead.id.slice(0, 8)}`} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>{t('leads.detail')}</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label={t('leads.contact')} value={<PhoneReveal phone={lead.phone} />} />
            <Field label={t('common.score')} value={<span className="inline-flex items-center gap-2"><StatusBadge value={lead.score} /> <span className="text-muted-foreground text-xs">{Array.isArray(lead.scoreReasons) ? lead.scoreReasons.join(', ') : ''}</span></span>} />
            <Field label={t('common.status')} value={<StatusBadge value={lead.status} />} />
            <Field label={t('leads.intent')} value={lead.intent || '—'} />
            <Field label={t('leads.area')} value={lead.area || '—'} />
            <Field label={t('leads.budget')} value={lead.budgetMax ? `${lead.currency || 'AED'} ${Number(lead.budgetMax).toLocaleString(locale)}` : '—'} />
            <Field label={t('leads.timeline')} value={lead.timeline || '—'} />
            <Field label={t('common.language')} value={lead.language || '—'} />
          </div>
          <form action={updateLeadStatus} className="flex flex-wrap gap-2 items-end pt-2 border-t">
            <input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="tenantId" value={tenantId} /><input type="hidden" name="leadId" value={leadId} /><input type="hidden" name="locale" value={locale} />
            <label className="text-sm">{t('leads.changeStatus')}
              <select name="status" defaultValue={lead.status} className="ms-2 border rounded px-2 py-1 bg-background">
                {['new','contacted','viewing_booked','won','lost','spam'].map(s=><option key={s} value={s}>{t(`status.${s}` as any)}</option>)}
              </select>
            </label>
            <Button type="submit" size="sm">{t('common.save')}</Button>
          </form>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{t('leads.notes')}</CardTitle></CardHeader><CardContent className="space-y-3">
          <form action={addLeadNote} className="space-y-2">
            <input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="tenantId" value={tenantId} /><input type="hidden" name="leadId" value={leadId} /><input type="hidden" name="locale" value={locale} />
            <Textarea name="body" placeholder={t('leads.notePlaceholder')} />
            <Button type="submit" size="sm">{t('leads.addNote')}</Button>
          </form>
          <div className="space-y-2 max-h-80 overflow-auto">
            {notes.length === 0 ? <p className="text-sm text-muted-foreground">{t('common.empty')}</p> : notes.map((n: any) => (
              <div key={n.id} className="border rounded p-2 text-sm"><div className="text-xs text-muted-foreground mb-1">{new Date(n.createdAt).toLocaleString(locale)}</div><div className="whitespace-pre-wrap">{n.body}</div></div>
            ))}
          </div>
        </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>{t('leads.timelineTitle')}</CardTitle></CardHeader><CardContent>
        {timeline.length === 0 ? <EmptyState message={t('common.empty')} /> : (
          <Table><TableHeader><TableRow><TableHead>{t('common.date')}</TableHead><TableHead>{t('conversations.direction')}</TableHead><TableHead>{t('conversations.type')}</TableHead><TableHead>{t('common.status')}</TableHead><TableHead>{t('conversations.messages')}</TableHead></TableRow></TableHeader>
            <TableBody>{timeline.map((m: any) => (
              <TableRow key={m.id}><TableCell className="whitespace-nowrap">{new Date(m.createdAt).toLocaleString(locale)}</TableCell><TableCell>{m.direction}</TableCell><TableCell>{m.type}</TableCell><TableCell><StatusBadge value={m.deliveryStatus} /></TableCell><TableCell className="max-w-xl whitespace-pre-wrap text-sm">{m.body || <span className="text-muted-foreground">{t('conversations.noBody')}</span>}</TableCell></TableRow>
            ))}</TableBody></Table>
        )}
      </CardContent></Card>
    </div>
  );
}

function Field({ label, value }: { label: string; value: any }) {
  return <div><div className="text-xs text-muted-foreground">{label}</div><div className="mt-0.5">{value}</div></div>;
}
