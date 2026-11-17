'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { maskPhone } from '@/lib/mask';

export function StatusBadge({ value }: { value?: string | null }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const v = String(value);
  const variant = v === 'hot' || v === 'failed' || v === 'spam' || v === 'lost' ? 'destructive'
    : v === 'warm' || v === 'waiting_human' || v === 'handed_off' || v === 'blocked' || v === 'queued' ? 'secondary'
    : 'default';
  return <Badge variant={variant as any} className="capitalize">{v.replace(/_/g, ' ')}</Badge>;
}

export function PhoneReveal({ phone }: { phone?: string | null }) {
  const t = useTranslations('common');
  const [show, setShow] = useState(false);
  if (!phone) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span dir="ltr" className="font-mono text-sm">{show ? phone : maskPhone(phone)}</span>
      <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setShow((s) => !s)}>
        {show ? t('mask') : t('reveal')}
      </Button>
    </span>
  );
}

export function EmptyState({ message }: { message?: string }) {
  const t = useTranslations('common');
  return <div className="py-12 text-center text-muted-foreground border rounded-md bg-muted/20">{message || t('empty')}</div>;
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const t = useTranslations('common');
  return (
    <Alert variant="destructive">
      <AlertTitle>{t('error')}</AlertTitle>
      <AlertDescription className="flex items-center justify-between gap-4">
        <span>{message || t('error')}</span>
        {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>{t('retry')}</Button>}
      </AlertDescription>
    </Alert>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-2">{Array.from({ length: cols }).map((__, j) => <Skeleton key={j} className="h-8 flex-1" />)}</div>
      ))}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground mt-1">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
