'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { ThemeProvider } from '@/components/theme-provider';
import { cn } from '@/lib/utils';

function ShellInner({ locale, csrf, children }: { locale: string; csrf: string; children: React.ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const other = locale === 'ar' ? 'en' : 'ar';
  const switchPath = pathname.replace(`/${locale}`, `/${other}`);
  const nav = [
    { href: `/${locale}/clients`, label: t('nav.clients') },
  ];
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-40">
        <div className="container mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href={`/${locale}/clients`} className="font-semibold tracking-tight">{t('app.title')}</Link>
            <nav className="hidden md:flex items-center gap-2">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className={cn('text-sm px-2 py-1 rounded hover:bg-accent', pathname.startsWith(n.href) && 'bg-accent')}>
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <Link href={switchPath} className="text-sm px-2 py-1 rounded hover:bg-accent">{other.toUpperCase()}</Link>
            <Button variant="ghost" size="sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? '☀' : '☾'}
            </Button>
            <form action={`/${locale}/logout`} method="POST">
              <input type="hidden" name="csrf" value={csrf} />
              <Button type="submit" variant="outline" size="sm">{t('app.logout')}</Button>
            </form>
          </div>
        </div>
      </header>
      <main className="flex-1 container mx-auto px-4 py-6">{children}</main>
    </div>
  );
}

export function AppShell(props: { locale: string; csrf: string; children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ShellInner {...props} />
    </ThemeProvider>
  );
}
