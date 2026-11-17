import { createHash, timingSafeEqual } from 'node:crypto';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ENV } from '../../config/env.token';
import type { Env } from '../../config/env.schema';
import { IS_PUBLIC_KEY } from './public.decorator';

/**
 * Global admin authentication. Every route is closed unless it is explicitly
 * marked @Public() (provider webhooks, health checks).
 *
 * - Accepts `x-admin-api-key: <key>` or `Authorization: Bearer <key>`.
 * - Compares SHA-256 digests with crypto.timingSafeEqual, so neither the key
 *   length nor a prefix can be inferred from response time.
 * - FAILS CLOSED: with no ADMIN_API_KEY configured (development), admin
 *   routes remain inaccessible — startup validation requires it in production.
 */
@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(ENV) private readonly env: Env,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    if (!this.env.ADMIN_API_KEY) {
      throw new UnauthorizedException('admin authentication is not configured');
    }

    const request = context.switchToHttp().getRequest<Request>();
    const provided = extractKey(request);
    if (!provided || !safeEqualSecret(provided, this.env.ADMIN_API_KEY)) {
      throw new UnauthorizedException('invalid admin credentials');
    }
    return true;
  }
}

export function extractKey(request: Request): string | undefined {
  const header = request.headers['x-admin-api-key'];
  const direct = Array.isArray(header) ? header[0] : header;
  if (direct?.trim()) return direct.trim();
  const authorization = request.headers.authorization;
  if (authorization?.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length).trim() || undefined;
  }
  return undefined;
}

/**
 * Constant-time secret comparison. Both sides are hashed first so the
 * comparison is always over 32 bytes, even when lengths differ.
 */
export function safeEqualSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided, 'utf8').digest();
  const b = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(a, b);
}
