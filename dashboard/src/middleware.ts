import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { locales, defaultLocale } from './i18n/config';
import { buildContentSecurityPolicy } from './lib/csp';

const intl = createMiddleware({ locales, defaultLocale, localePrefix: 'always' });

const PUBLIC_FILE = /\.(.*)$/;

export default function middleware(req: NextRequest) {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const nonce = btoa(String.fromCharCode(...bytes));
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  const withNonce = new NextRequest(req.nextUrl, { headers });

  const response = PUBLIC_FILE.test(req.nextUrl.pathname) || req.nextUrl.pathname.startsWith('/_next')
    ? NextResponse.next()
    : intl(withNonce);
  response.headers.set('Content-Security-Policy', buildContentSecurityPolicy(nonce));
  return response;
}

export const config = { matcher: ['/((?!_next|.*\\..*).*)'] };
