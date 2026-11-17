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
import { WebhooksController } from '../../src/webhooks/webhooks.controller';
import { WhatsappSignatureService } from '../../src/webhooks/whatsapp-signature.service';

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
      ],
      providers: [
        { provide: APP_GUARD, useClass: AdminApiKeyGuard },
        { provide: ENV, useValue: { ADMIN_API_KEY: ADMIN_KEY } },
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
        { provide: ListingsService, useValue: { list: jest.fn().mockResolvedValue([]) } },
        { provide: ConversationsService, useValue: { resume: jest.fn().mockResolvedValue(true) } },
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
    ['get', '/tenants/t-1/listings'],
    ['post', '/tenants/t-1/listings'],
    ['put', '/tenants/t-1/listings/l-1'],
    ['delete', '/tenants/t-1/listings/l-1'],
    ['post', '/tenants/t-1/listings/import'],
    ['post', '/tenants/t-1/conversations/c-1/resume'],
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
    await request(app.getHttpServer())
      .get('/tenants/t-1/listings')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200, []);
    await request(app.getHttpServer())
      .post('/tenants/t-1/conversations/c-1/resume')
      .set('x-admin-api-key', ADMIN_KEY)
      .expect(200, { resumed: true });
  });
});
