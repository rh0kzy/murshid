'use client';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line } from 'recharts';

export function OverviewCharts({ data, locale }: { data: any; locale: string }) {
  const t = useTranslations();
  const statusData = Object.entries(data.leads?.byStatus || {}).map(([name, value]) => ({ name: t(`status.${name}` as any, { default: name }), value: Number(value) }));
  const scoreData = Object.entries(data.leads?.byScore || {}).map(([name, value]) => ({ name: t(`status.${name}` as any, { default: name }), value: Number(value) }));
  const hotData = (data.hotPerDay || []).map((d: any) => ({ day: new Date(d.day).toLocaleDateString(locale), count: Number(d.count) }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title={t('tenant.leadsByStatus')} empty={statusData.length === 0} emptyMsg={t('tenant.noChartData')}>
        <ResponsiveContainer width="100%" height={260}><BarChart data={statusData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" fill="hsl(var(--primary))" /></BarChart></ResponsiveContainer>
      </ChartCard>
      <ChartCard title={t('tenant.leadsByScore')} empty={scoreData.length === 0} emptyMsg={t('tenant.noChartData')}>
        <ResponsiveContainer width="100%" height={260}><BarChart data={scoreData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" fill="hsl(var(--chart-2, 160 60% 45%))" /></BarChart></ResponsiveContainer>
      </ChartCard>
      <ChartCard title={t('tenant.hotPerDay')} empty={hotData.length === 0} emptyMsg={t('tenant.noChartData')} className="lg:col-span-2">
        <ResponsiveContainer width="100%" height={260}><LineChart data={hotData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" /><YAxis allowDecimals={false} /><Tooltip /><Line type="monotone" dataKey="count" stroke="hsl(var(--primary))" strokeWidth={2} dot /></LineChart></ResponsiveContainer>
      </ChartCard>
    </div>
  );
}

function ChartCard({ title, children, empty, emptyMsg, className }: any) {
  return (
    <Card className={className}><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>{empty ? <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">{emptyMsg}</div> : children}</CardContent></Card>
  );
}
