import { createHmac } from 'node:crypto';
import { WhatsappSignatureService, safeEqualHex } from './whatsapp-signature.service';
import type { Env } from '../config/env.schema';

function makeService(appSecret?: string): WhatsappSignatureService {
  const env = { WHATSAPP_APP_SECRET: appSecret } as Env;
  return new WhatsappSignatureService(env);
}

const SECRET = 'test-app-secret';
const BODY = Buffer.from('{"object":"whatsapp_business_account"}');
const SIGN = (body: Buffer, secret: string): string =>
  'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

describe('WhatsappSignatureService', () => {
  it('accepts a valid signature', () => {
    const service = makeService(SECRET);
    expect(service.verify(BODY, SIGN(BODY, SECRET))).toBe(true);
  });

  it('rejects a missing signature header', () => {
    expect(makeService(SECRET).verify(BODY, undefined)).toBe(false);
  });

  it('rejects when the app secret is not configured', () => {
    expect(makeService(undefined).verify(BODY, SIGN(BODY, SECRET))).toBe(false);
  });

  it('rejects a tampered body (signature made over different bytes)', () => {
    const service = makeService(SECRET);
    const tampered = Buffer.from('{"object":"whatsapp_business_account","entry":[]}');
    expect(service.verify(tampered, SIGN(BODY, SECRET))).toBe(false);
  });

  it('rejects a signature made with the wrong secret', () => {
    expect(makeService(SECRET).verify(BODY, SIGN(BODY, 'other-secret'))).toBe(false);
  });

  it('rejects garbage header formats without crashing', () => {
    const service = makeService(SECRET);
    expect(service.verify(BODY, 'not-hex')).toBe(false);
    expect(service.verify(BODY, 'sha1=abcdef')).toBe(false);
    expect(service.verify(BODY, 'sha256=')).toBe(false);
  });

  it('rejects an empty raw body', () => {
    expect(makeService(SECRET).verify(undefined, SIGN(BODY, SECRET))).toBe(false);
  });

  it('reports configured state', () => {
    expect(makeService(SECRET).isConfigured).toBe(true);
    expect(makeService(undefined).isConfigured).toBe(false);
  });
});

describe('safeEqualHex', () => {
  it('is length-safe (never throws on mismatched lengths)', () => {
    expect(safeEqualHex('abc', 'abcd')).toBe(false);
    expect(safeEqualHex('', '')).toBe(false);
    expect(safeEqualHex('abc', 'abc')).toBe(true);
  });
});
