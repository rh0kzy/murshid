import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { isRtl, locales } from '@/i18n/config';
import en from '@/messages/en.json';
import ar from '@/messages/ar.json';

function LocaleProbe({ locale }: { locale: 'en' | 'ar' }) {
  const messages = locale === 'ar' ? ar : en;
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div dir={isRtl(locale) ? 'rtl' : 'ltr'} data-testid="root">
        <span>{messages.nav.clients}</span>
      </div>
    </NextIntlClientProvider>
  );
}

describe('locale switching and RTL', () => {
  it('supports en and ar locales', () => {
    expect(locales).toContain('en');
    expect(locales).toContain('ar');
  });
  it('marks arabic as RTL only', () => {
    expect(isRtl('ar')).toBe(true);
    expect(isRtl('en')).toBe(false);
  });
  it('renders english strings and ltr', () => {
    render(<LocaleProbe locale="en" />);
    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('Clients')).toBeInTheDocument();
  });
  it('renders arabic strings and rtl', () => {
    render(<LocaleProbe locale="ar" />);
    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('العملاء')).toBeInTheDocument();
  });
});
