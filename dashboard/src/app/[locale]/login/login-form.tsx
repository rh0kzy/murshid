'use client';

import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { loginAction } from './actions';

export function LoginForm({ locale, error, configOk }: { locale: string; error?: string; configOk: boolean }) {
  const t = useTranslations('login');
  const msg = !configOk ? t('required') : error === 'rateLimited' ? t('rateLimited') : error === 'invalid' ? t('error') : error === 'required' ? t('required') : null;
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-muted/30">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          {msg && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{msg}</AlertDescription>
            </Alert>
          )}
          <form action={loginAction} className="space-y-4">
            <input type="hidden" name="locale" value={locale} />
            <div className="space-y-2">
              <Label htmlFor="username">{t('username')}</Label>
              <Input id="username" name="username" autoComplete="username" required disabled={!configOk} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{t('password')}</Label>
              <Input id="password" name="password" type="password" autoComplete="current-password" required disabled={!configOk} />
            </div>
            <Button type="submit" className="w-full" disabled={!configOk}>{t('submit')}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
