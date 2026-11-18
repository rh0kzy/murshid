import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AdminApiKeyGuard } from '../../src/common/auth/admin-api-key.guard';
import { PrismaService } from '../../src/common/prisma.service';
import { ENV } from '../../src/config/env.token';
import { ChannelRegistry } from '../../src/channels/channel.registry';
import { ConversationsController } from '../../src/conversations/conversations.controller';
import { ConversationsService } from '../../src/conversations/conversations.service';
import { HealthController } from '../../src/health/health.controller';
import { InboundQueueProducer, REDIS_CONNECTION } from '../../src/queue/inbound-queue.producer';
import { ListingsController } from '../../src/listings/listings.controller';
import { ListingsService } from '../../src/listings/listings.service';
import { TenantsController } from '../../src/tenants/tenants.controller';
import { TenantsService } from '../../src/tenants/tenants.service';
import { UsageController } from '../../src/usage/usage.controller';
import { UsageService } from '../../src/usage/usage.service';
import { WebhooksController } from '../../src/webhooks/webhooks.controller';
import { WhatsappSignatureService } from '../../src/webhooks/whatsapp-signature.service';
// M1: the webhook controller now depends on the Redis-backed limiter.
import { WebhookRateLimitService } from '../../src/webhooks/webhook-rate-limit.service';
import { LeadsController } from '../../src/leads/leads.controller';
import { LeadsService } from '../../src/leads/leads.service';
import { HandoffController } from '../../src/handoff/handoff.controller';
import { HandoffService } from '../../src/handoff/handoff.service';
import { MetricsController } from '../../src/metrics/metrics.controller';
import { MetricsService } from '../../src/metrics/metrics.service';
import { PrivacyController } from '../../src/privacy/privacy.controller';
import { PrivacyService } from '../../src/privacy/privacy.service';

const ADMIN_KEY = 'k'.repeat(40);

/**
 * Route-level authentication contract: only the WhatsApp webhook and health
 * checks are public; every admin route rejects unauthenticated requests even
 * before validation or service logic runs.
 */
describe('admin route authentication', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const connector = {
      channel: 'whatsapp',
      verifyWebhook: () => ({ ok: true, challenge: 'challenge-1' }),
      parseInbound: () => ({ messages: [], statuses: [] }),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [
        HealthController,
        WebhooksController,
        ListingsController,
        ConversationsController,
        LeadsController,
        HandoffController,
        MetricsController,
        PrivacyController,
        TenantsController,
        UsageController,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AdminApiKeyGuard },
        {
          provide: ENV,
          useValue: {
            ADMIN_API_KEY: ADMIN_KEY,
            WEBHOOK_MAX_BODY_BYTES: 262_144,
            WEBHOOK_RATE_LIMIT_PER_SOURCE: 120,
            WEBHOOK_RATE_LIMIT_PER_TENANT: 120,
            WEBHOOK_RATE_LIMIT_WINDOW_MS: 60_000,
          },
        },
        {
          provide: PrismaService,
          useValue: { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) },
        },
        { provide: REDIS_CONNECTION, useValue: { ping: jest.fn().mockResolvedValue('PONG') } },
        { provide: ChannelRegistry, useValue: { get: () => connector } },
        { provide: InboundQueueProducer, useValue: { enqueueWebhookEnvelope: jest.fn() } },
        {
          provide: WhatsappSignatureService,
          useValue: { verify: () => true, isConfigured: true },
        },
        // M1: limiter always allows in this auth-contract test; behaviour is
        // covered by webhook-limits.spec.ts.
        {
          provide: WebhookRateLimitService,
          useValue: { check: jest.fn().mockResolvedValue({ ok: true, retryAfterMs: 0 }) },
        },
        { provide: ListingsService, useValue: { list: jest.fn().mockResolvedValue([]) } },
        {
          provide: ConversationsService,
          useValue: {
            resume: jest.fn().mockResolvedValue(true),
            list: jest.fn().mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 }),
            getTranscript: jest.fn().mockResolvedValue({ conversation: { id: 'c-1' }, messages: [], handoffs: [], decisions: [] }),
          },
        },
        { provide: LeadsService, useValue: { list: jest.fn().mockResolvedValue([]), get: jest.fn().mockResolvedValue(null), setStatus: jest.fn().mockResolvedValue(true), addNote: jest.fn().mockResolvedValue({ id: 'n1' }) } },
        { provide: HandoffService, useValue: { close: jest.fn().mockResolvedValue(true), list: jest.fn().mockResolvedValue([]) } },
        { provide: MetricsService, useValue: { leadsSummary: jest.fn().mockResolvedValue({}), hotLeadsPerDay: jest.fn().mockResolvedValue([]), handoffRate: jest.fn().mockResolvedValue({}), avgTimeToFirstAlertMs: jest.fn().mockResolvedValue({}), alertDeliverySuccessRate: jest.fn().mockResolvedValue({}) } },
        { provide: PrivacyService, useValue: { deleteCustomerData: jest.fn().mockResolvedValue({ deleted: true, counts: {} }) } },
        { provide: TenantsService, useValue: { listTenants: jest.fn().mockResolvedValue([]), getTenantDetail: jest.fn().mockResolvedValue({ id: 't-1', slug: 's', name: 'n', languages: ['en'], timezone: 'UTC', channels: [] }) } },
        { provide: UsageService, useValue: { getDashboardStats: jest.fn().mockResolvedValue({ totals: {}, byStep: [], byModel: [], latency: [], daily: [] }) } },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('exposes the health checks without a key', async () => {
    await request(app.getHttpServer()).get('/healthz').expect(200);
    await request(app.getHttpServer()).get('/healthz/ready').expect(200);
  });

  it('exposes the WhatsApp webhook without a key', async () => {
    await request(app.getHttpServer())
      .get('/webhooks/whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'x', 'hub.challenge': 'challenge-1' })
      .expect(200, 'challenge-1');
    await request(app.getHttpServer()).post('/webhooks/whatsapp').send({}).expect(200);
  });

  it.each([
    ['get', '/tenants'],
    ['get', '/tenants/t-1'],
    ['get', '/tenants/t-1/listings'],
    ['post', '/tenants/t-1/listings'],
    ['put', '/tenants/t-1/listings/l-1'],
    ['delete', '/tenants/t-1/listings/l-1'],
    ['post', '/tenants/t-1/listings/import'],
    ['get', '/tenants/t-1/conversations'],
    ['get', '/tenants/t-1/conversations/c-1'],
    ['post', '/tenants/t-1/conversations/c-1/resume'],
    ['get', '/tenants/t-1/handoffs'],
    ['post', '/tenants/t-1/handoffs/h-1/close'],
    ['get', '/tenants/t-1/leads'],
    ['get', '/tenants/t-1/leads/l-1'],
    ['patch', '/tenants/t-1/leads/l-1/status'],
    ['post', '/tenants/t-1/leads/l-1/notes'],
    ['get', '/tenants/t-1/metrics/leads'],
    ['get', '/tenants/t-1/metrics/hot-leads-per-day'],
    ['get', '/tenants/t-1/metrics/handoff-rate'],
    ['get', '/tenants/t-1/metrics/time-to-first-alert'],
    ['get', '/tenants/t-1/metrics/delivery-success-rate'],
    ['get', '/tenants/t-1/usage'],
    ['delete', '/tenants/t-1/customers/%2B971500000001/data'],
  ] as const)('rejects unauthenticated %s %s', async (method, path) => {
    await request(app.getHttpServer())[method](path).send({}).expect(401);
  });

  it('rejects a wrong admin key', async () => {
    await request(app.getHttpServer())
      .get('/tenants/t-1/listings')
      .set('x-admin-api-key', 'wrong')
      .expect(401);
  });

  it('allows admin routes with the configured key', async () => {
    await request(app.getHttpServer()).get('/tenants').set('x-admin-api-key', ADMIN_KEY).expect(200);
    await request(app.getHttpServer()).get('/tenants/t-1').set('x-admin-api-key', ADMIN_KEY).expect(200);
    await request(app.getHttpServer())
      .get('/tenants/t-1/listings')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200, []);
    await request(app.getHttpServer())
      .get('/tenants/t-1/conversations')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200);
    await request(app.getHttpServer())
      .get('/tenants/t-1/conversations/c-1')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200);
    await request(app.getHttpServer())
      .post('/tenants/t-1/conversations/c-1/resume')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200, { resumed: true });
    await request(app.getHttpServer())
      .get('/tenants/t-1/handoffs')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200);
    await request(app.getHttpServer())
      .get('/tenants/t-1/leads')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200);
    await request(app.getHttpServer())
      .get('/tenants/t-1/metrics/leads')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200);
    await request(app.getHttpServer())
      .get('/tenants/t-1/usage')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200);
    await request(app.getHttpServer())
      .post('/tenants/t-1/handoffs/h-1/close')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(201);
  });
});
