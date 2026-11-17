'use client';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from 'recharts';

export function UsageCharts({ data, locale }: { data: any; locale: string }) {
  const t = useTranslations();
  const daily = (data.daily || []).map((d: any) => ({ day: new Date(d.day).toLocaleDateString(locale), cost: Number(d.costEstimate||0), tokens: Number(d.tokensIn||0)+Number(d.tokensOut||0) }));
  if (daily.length === 0) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader><CardTitle className="text-base">{t('usage.daily')} — {t('usage.cost')}</CardTitle></CardHeader><CardContent>
        <ResponsiveContainer width="100%" height={260}><LineChart data={daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" /><YAxis /><Tooltip /><Line type="monotone" dataKey="cost" stroke="hsl(var(--primary))" strokeWidth={2} dot /></LineChart></ResponsiveContainer>
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">{t('usage.daily')} — Tokens</CardTitle></CardHeader><CardContent>
        <ResponsiveContainer width="100%" height={260}><BarChart data={daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" /><YAxis /><Tooltip /><Bar dataKey="tokens" fill="hsl(var(--chart-2, 160 60% 45%))" /></BarChart></ResponsiveContainer>
      </CardContent></Card>
    </div>
  );
}
