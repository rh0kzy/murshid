import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { locales, defaultLocale } from './i18n/config';

const intl = createMiddleware({ locales, defaultLocale, localePrefix: 'always' });

const PUBLIC_FILE = /\.(.*)$/;

export default function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith('/api') || pathname.startsWith('/_next') || PUBLIC_FILE.test(pathname)) {
    return NextResponse.next();
  }
  return intl(req);
}

export const config = { matcher: ['/((?!_next|.*\\..*).*)'] };
