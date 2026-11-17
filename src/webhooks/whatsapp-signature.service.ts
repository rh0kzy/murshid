import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';

/**
 * X-Hub-Signature-256 verification for Meta webhooks.
 *
 * Meta signs the RAW request body: `sha256=HMAC_SHA256(appSecret, body)`.
 * Comparison must be constant-time and both inputs must have equal length
 * before timingSafeEqual (it throws otherwise — never leak that via a crash
 * with payload details).
 *
 * Security rules enforced here:
 * - missing header → rejected
 * - tampered body → rejected
 * - no payload details in errors (callers log a generic warning only)
 */
@Injectable()
export class WhatsappSignatureService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  /** True when the app secret is configured (POSTs are rejected while unset). */
  get isConfigured(): boolean {
    return Boolean(this.env.WHATSAPP_APP_SECRET);
  }

  verify(rawBody: Buffer | undefined, signatureHeader: string | undefined): boolean {
    if (!this.env.WHATSAPP_APP_SECRET || !signatureHeader || !rawBody?.length) {
      return false;
    }
    const expected = this.computeSignature(rawBody);
    if (!signatureHeader.startsWith('sha256=')) return false;
    const provided = signatureHeader.slice('sha256='.length).toLowerCase();
    return safeEqualHex(expected, provided);
  }

  private computeSignature(rawBody: Buffer): string {
    return createHmac('sha256', this.env.WHATSAPP_APP_SECRET as string)
      .update(rawBody)
      .digest('hex');
  }
}

/** Length-safe constant-time comparison; false on any mismatch in length. */
export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}
