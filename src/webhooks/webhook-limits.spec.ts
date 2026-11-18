import { logger } from '../common/logger';
import { WebhooksController } from './webhooks.controller';
import { extractAccountRef } from './webhook-limits';
import { WebhookRateLimitService } from './webhook-rate-limit.service';

const env = {
  WEBHOOK_MAX_BODY_BYTES: 262_144,
  WEBHOOK_RATE_LIMIT_PER_SOURCE: 120,
  WEBHOOK_RATE_LIMIT_PER_TENANT: 120,
  WEBHOOK_RATE_LIMIT_WINDOW_MS: 60_000,
} as never;

describe('extractAccountRef', () => {
  it('extracts the phone_number_id used as the per-tenant webhook key', () => {
    expect(
      extractAccountRef({
        entry: [{ changes: [{ value: { metadata: { phone_number_id: '123456789' } } }] }],
      }),
    ).toBe('123456789');
  });

  it('returns undefined for malformed payloads without throwing', () => {
    expect(extractAccountRef({ entry: 'nope' })).toBeUndefined();
    expect(extractAccountRef(undefined)).toBeUndefined();
  });
});

describe('WebhookRateLimitService', () => {
  function serviceWith(reply: unknown) {
    const redis = { eval: jest.fn().mockResolvedValue(reply) };
    return { service: new WebhookRateLimitService(redis as never), redis };
  }

  it('allows a request under the limit', async () => {
    const { service } = serviceWith([1, 0]);
    const result = await service.check('webhook:source:1.2.3.4', 120, 60_000);
    expect(result).toEqual({ ok: true, retryAfterMs: 0 });
  });

  it('rejects a request over the limit with a retry delay', async () => {
    const { service } = serviceWith([0, 42_000]);
    const result = await service.check('webhook:tenant:123', 120, 60_000);
    expect(result.ok).toBe(false);
    expect(result.retryAfterMs).toBe(42_000);
  });

  it('fails open when Redis is unavailable', async () => {
    const redis = { eval: jest.fn().mockRejectedValue(new Error('redis down')) };
    const service = new WebhookRateLimitService(redis as never);
    await expect(service.check('webhook:source:1.2.3.4', 120, 60_000)).resolves.toEqual({
      ok: true,
      retryAfterMs: 0,
    });
  });
});

describe('WebhooksController body limits', () => {
  function controller() {
    return new WebhooksController(
      { get: () => ({ channel: 'whatsapp' }) } as never,
      { enqueueWebhookEnvelope: jest.fn() } as never,
      { verify: () => true, isConfigured: true } as never,
      { check: jest.fn().mockResolvedValue({ ok: true, retryAfterMs: 0 }) } as never,
      env,
    );
  }

  it('rejects an oversized body with 413 without logging payload content', async () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined as never);
    try {
      const req = {
        rawBody: Buffer.alloc(300_000),
        body: { customerSecret: 'DO_NOT_LOG_THIS_PII' },
        ip: '1.2.3.4',
      };
      await expect(controller().receive(req as never, 'whatsapp', 'sha256=valid')).rejects.toMatchObject({ status: 413 });
      expect(JSON.stringify(warn.mock.calls)).not.toContain('DO_NOT_LOG_THIS_PII');
    } finally {
      warn.mockRestore();
    }
  });

  it('rejects a tenant over its rate limit without logging payload content', async () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined as never);
    try {
      const rateLimit = {
        check: jest.fn().mockResolvedValueOnce({ ok: true, retryAfterMs: 0 }).mockResolvedValueOnce({ ok: false, retryAfterMs: 1_000 }),
      };
      const ctrl = new WebhooksController(
        { get: () => ({ channel: 'whatsapp' }) } as never,
        { enqueueWebhookEnvelope: jest.fn() } as never,
        { verify: () => true, isConfigured: true } as never,
        rateLimit as never,
        env,
      );
      const req = {
        rawBody: Buffer.from('{}'),
        body: { entry: [{ changes: [{ value: { metadata: { phone_number_id: '123' } } }] }], customerSecret: 'DO_NOT_LOG_THIS_PII' },
        ip: '1.2.3.4',
      };
      await expect(ctrl.receive(req as never, 'whatsapp', 'sha256=valid')).rejects.toMatchObject({ status: 429 });
      expect(JSON.stringify(warn.mock.calls)).not.toContain('DO_NOT_LOG_THIS_PII');
    } finally {
      warn.mockRestore();
    }
  });
});
