import type { ExecutionContext } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Env } from '../../config/env.schema';
import { AdminApiKeyGuard, extractKey, safeEqualSecret } from './admin-api-key.guard';

const KEY = 'k'.repeat(40);

function env(key?: string): Env {
  return { ADMIN_API_KEY: key } as Env;
}

function httpContext(request: Partial<Request>, isPublic = false): ExecutionContext {
  void isPublic;
  return {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

function guardWith(isPublic: boolean, key?: string): AdminApiKeyGuard {
  const reflector = {
    getAllAndOverride: () => isPublic,
  } as unknown as Reflector;
  return new AdminApiKeyGuard(reflector, env(key));
}

describe('AdminApiKeyGuard', () => {
  it('allows @Public routes without credentials', () => {
    expect(guardWith(true).canActivate(httpContext({}, true))).toBe(true);
  });

  it('fails closed when ADMIN_API_KEY is not configured', () => {
    expect(() =>
      guardWith(false).canActivate(httpContext({ headers: { 'x-admin-api-key': KEY } })),
    ).toThrow(UnauthorizedException);
  });

  it('rejects missing or wrong credentials', () => {
    expect(() => guardWith(false, KEY).canActivate(httpContext({ headers: {} }))).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      guardWith(false, KEY).canActivate(
        httpContext({ headers: { 'x-admin-api-key': 'wrong-key' } }),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('accepts the x-admin-api-key header', () => {
    expect(
      guardWith(false, KEY).canActivate(
        httpContext({ headers: { 'x-admin-api-key': KEY } }),
      ),
    ).toBe(true);
  });

  it('accepts a Bearer token', () => {
    expect(
      guardWith(false, KEY).canActivate(
        httpContext({ headers: { authorization: `Bearer ${KEY}` } }),
      ),
    ).toBe(true);
  });

  it('extracts keys from either header form', () => {
    expect(extractKey({ headers: { 'x-admin-api-key': ' a ' } } as unknown as Request)).toBe('a');
    expect(
      extractKey({ headers: { authorization: 'Bearer  b ' } } as unknown as Request),
    ).toBe('b');
    expect(extractKey({ headers: {} } as unknown as Request)).toBeUndefined();
    expect(
      extractKey({ headers: { authorization: 'Basic abc' } } as unknown as Request),
    ).toBeUndefined();
  });

  it('compares secrets in constant time (hash + timingSafeEqual)', () => {
    expect(safeEqualSecret(KEY, KEY)).toBe(true);
    expect(safeEqualSecret(KEY, `${KEY}x`)).toBe(false);
    expect(safeEqualSecret('', KEY)).toBe(false);
    expect(safeEqualSecret(KEY, '')).toBe(false);
  });
});
