import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { PageHeader, EmptyState, ErrorState } from '@/components/ui-helpers';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { UsageCharts } from './usage-charts';

export default async function UsagePage({ params, searchParams }: { params: Promise<{ locale: string; tenantId: string }>; searchParams: Promise<{ days?: string }> }) {
  const { locale, tenantId } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale });
  let data: any = null; let error: string | null = null;
  try { data = await api.get(`/tenants/${tenantId}/usage${sp.days ? `?days=${sp.days}` : ''}`); } catch (e) { error = e instanceof Error ? e.message : 'Failed'; }
  const totals = data?.totals || { tokensIn: 0, tokensOut: 0, costEstimate: 0, count: 0 };
  return (
    <div className="space-y-6">
      <PageHeader title={t('usage.title')} />
      {error ? <ErrorState message={error} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat title={t('usage.tokensIn')} value={Number(totals.tokensIn||0).toLocaleString(locale)} />
            <Stat title={t('usage.tokensOut')} value={Number(totals.tokensOut||0).toLocaleString(locale)} />
            <Stat title={t('usage.cost')} value={`$${Number(totals.costEstimate||0).toFixed(4)}`} />
            <Stat title={t('usage.count')} value={Number(totals.count||0).toLocaleString(locale)} />
          </div>
          {totals.count === 0 ? <EmptyState message={t('usage.empty')} /> : (
            <>
              <UsageCharts data={data} locale={locale} />
              <div className="grid gap-4 lg:grid-cols-2">
                <Card><CardHeader><CardTitle className="text-base">{t('usage.byStep')}</CardTitle></CardHeader><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>{t('usage.step')}</TableHead><TableHead>{t('usage.tokensIn')}</TableHead><TableHead>{t('usage.tokensOut')}</TableHead><TableHead>{t('usage.cost')}</TableHead><TableHead>{t('usage.count')}</TableHead></TableRow></TableHeader><TableBody>{(data.byStep||[]).map((r:any,i:number)=>(<TableRow key={i}><TableCell>{r.step}</TableCell><TableCell>{Number(r.tokensIn).toLocaleString(locale)}</TableCell><TableCell>{Number(r.tokensOut).toLocaleString(locale)}</TableCell><TableCell>${Number(r.costEstimate).toFixed(4)}</TableCell><TableCell>{Number(r.count).toLocaleString(locale)}</TableCell></TableRow>))}</TableBody></Table></CardContent></Card>
                <Card><CardHeader><CardTitle className="text-base">{t('usage.byModel')}</CardTitle></CardHeader><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>{t('usage.model')}</TableHead><TableHead>{t('usage.tokensIn')}</TableHead><TableHead>{t('usage.tokensOut')}</TableHead><TableHead>{t('usage.cost')}</TableHead><TableHead>{t('usage.count')}</TableHead></TableRow></TableHeader><TableBody>{(data.byModel||[]).map((r:any,i:number)=>(<TableRow key={i}><TableCell className="font-mono text-xs">{r.model}</TableCell><TableCell>{Number(r.tokensIn).toLocaleString(locale)}</TableCell><TableCell>{Number(r.tokensOut).toLocaleString(locale)}</TableCell><TableCell>${Number(r.costEstimate).toFixed(4)}</TableCell><TableCell>{Number(r.count).toLocaleString(locale)}</TableCell></TableRow>))}</TableBody></Table></CardContent></Card>
              </div>
              <Card><CardHeader><CardTitle className="text-base">{t('usage.latency')}</CardTitle></CardHeader><CardContent className="p-0">{(data.latency||[]).length===0 ? <div className="p-6 text-sm text-muted-foreground">{t('usage.noLatency')}</div> : <Table><TableHeader><TableRow><TableHead>{t('usage.step')}</TableHead><TableHead>{t('usage.model')}</TableHead><TableHead>{t('usage.p50')}</TableHead><TableHead>{t('usage.p95')}</TableHead><TableHead>{t('usage.count')}</TableHead></TableRow></TableHeader><TableBody>{data.latency.map((r:any,i:number)=>(<TableRow key={i}><TableCell>{r.step}</TableCell><TableCell className="font-mono text-xs">{r.model}</TableCell><TableCell>{r.p50Ms ?? '—'}</TableCell><TableCell>{r.p95Ms ?? '—'}</TableCell><TableCell>{Number(r.count).toLocaleString(locale)}</TableCell></TableRow>))}</TableBody></Table>}</CardContent></Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
function Stat({ title, value }: { title: string; value: string }) { return <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle></CardHeader><CardContent><div className="text-2xl font-semibold">{value}</div></CardContent></Card>; }
