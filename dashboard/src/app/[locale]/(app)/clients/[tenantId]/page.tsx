import { getTranslations } from 'next-intl/server';
import { api } from '@/lib/backend';
import { PageHeader, ErrorState, EmptyState } from '@/components/ui-helpers';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Poll } from '@/components/poll';
import { OverviewCharts } from './overview-charts';

export default async function TenantOverview({ params }: { params: Promise<{ locale: string; tenantId: string }> }) {
  const { locale, tenantId } = await params;
  const t = await getTranslations({ locale });
  let data: any = null; let error: string | null = null;
  try {
    const [leads, hotPerDay, handoffRate, tta, delivery] = await Promise.all([
      api.get(`/tenants/${tenantId}/metrics/leads`),
      api.get(`/tenants/${tenantId}/metrics/hot-leads-per-day?days=14`),
      api.get(`/tenants/${tenantId}/metrics/handoff-rate`),
      api.get(`/tenants/${tenantId}/metrics/time-to-first-alert`),
      api.get(`/tenants/${tenantId}/metrics/delivery-success-rate`),
    ]);
    data = { leads, hotPerDay, handoffRate, tta, delivery };
  } catch (e) { error = e instanceof Error ? e.message : 'Failed'; }
  return (
    <div>
      <Poll intervalMs={20000} />
      <PageHeader title={t('tenant.overview')} />
      {error ? <ErrorState message={error} /> : !data ? <EmptyState /> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard title={t('tenant.conversations')} value={data.handoffRate?.conversations ?? 0} />
            <MetricCard title={t('tenant.handoffs')} value={data.handoffRate?.handoffs ?? 0} subtitle={`${t('tenant.rate')}: ${((data.handoffRate?.rate ?? 0) * 100).toFixed(1)}%`} />
            <MetricCard title={t('tenant.timeToFirstAlert')} value={data.tta?.avgMs != null ? `${Math.round(data.tta.avgMs)} ms` : '—'} />
            <MetricCard title={t('tenant.deliverySuccess')} value={data.delivery?.total ? `${((data.delivery.rate ?? 0) * 100).toFixed(1)}%` : '—'} subtitle={`${data.delivery?.sent ?? 0}/${data.delivery?.total ?? 0}`} />
          </div>
          <OverviewCharts data={data} locale={locale} />
        </div>
      )}
    </div>
  );
}

function MetricCard({ title, value, subtitle }: { title: string; value: any; subtitle?: string }) {
  return (
    <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle></CardHeader>
      <CardContent><div className="text-2xl font-semibold">{String(value)}</div>{subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}</CardContent></Card>
  );
}
