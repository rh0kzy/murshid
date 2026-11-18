import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { logger } from '../common/logger';
import { PrismaService } from '../common/prisma.service';
import { isInQuietHours, resolveAlertConfig } from '../alerts/alert.config';
import { REDIS_CONNECTION } from '../queue/inbound-queue.producer';
import { NOTIFICATIONS_QUEUE, type NotificationJob } from './notification.types';
import { NotificationDeliveryService } from './delivery/notification-delivery.service';
import { NotificationService } from './notification.service';
import { DeadLetterQueueService } from '../common/dead-letter.service';
import { closeWorkerGracefully } from '../common/queue-reliability';

@Injectable()
export class NotificationsConsumer implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker<NotificationJob>;
  private connection?: Redis;

  constructor(
    @Inject(REDIS_CONNECTION) _shared: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly delivery: NotificationDeliveryService,
    private readonly notifications: NotificationService,
    private readonly deadLetter: DeadLetterQueueService,
  ) { void _shared; }

  async onModuleInit(): Promise<void> {
    this.connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    this.worker = new Worker<NotificationJob>(
      NOTIFICATIONS_QUEUE,
      async (job) => this.process(job.data),
      {
        connection: this.connection,
        prefix: `murshid:${this.env.NODE_ENV}`,
        concurrency: 3,
      },
    );
    this.worker.on('failed', (job, err) => {
      logger.error({ msg: 'notification job failed', jobId: job?.id, error: err.message.slice(0, 200) });
      if (job) void this.deadLetter?.record(NOTIFICATIONS_QUEUE, job as never, err);
    });
  }

  async process(job: NotificationJob): Promise<void> {
    const row = await this.prisma.notification.findUnique({ where: { id: job.notificationId } });
    if (!row) return;
    if (row.status === 'sent' || row.status === 'skipped') return;

    const tenant = await this.prisma.tenant.findUnique({ where: { id: row.tenantId } });
    if (!tenant) return;
    const cfg = resolveAlertConfig(tenant.alertConfig ?? tenant.escalation, tenant.timezone);
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    const deferred = Boolean(payload['deferQuietHours']);
    const urgent = Boolean(payload['urgent']);
    if (deferred && isInQuietHours(cfg.quietHours, new Date()) && !(urgent && cfg.bypassQuietHoursForUrgent)) {
      // M7: reschedule instead of throwing — retries must not be consumed by
      // an expected business condition.
      await this.notifications.reschedule(row.id, 15 * 60_000);
      logger.info({ msg: 'notification deferred by quiet hours', notificationId: row.id });
      return;
    }

    const rendered = (payload['rendered'] as Record<string, unknown> | undefined) ?? { subject: 'Alert', text: 'Alert', templateParams: [] as string[] };
    const result = await this.delivery.deliver(row.tenantId, row.channel as 'whatsapp' | 'email' | 'log', {
      subject: String(rendered['subject'] ?? 'Alert'),
      text: String(rendered['text'] ?? ''),
      template: cfg.whatsappTemplate ? { name: cfg.whatsappTemplate.name, language: cfg.whatsappTemplate.language, params: (rendered['templateParams'] as string[] | undefined) ?? [] } : null,
    });

    const attempts = row.attempts + 1;
    if (result.result.ok) {
      await this.prisma.notification.update({
        where: { id: row.id },
        data: { status: 'sent', attempts, sentAt: new Date(), lastError: null },
      });
      return;
    }
    if (result.result.skipped) {
      await this.prisma.notification.update({
        where: { id: row.id },
        data: { status: 'skipped', attempts, skippedAt: new Date(), skipReason: result.result.skipReason ?? 'skipped' },
      });
      return;
    }
    // failure: let BullMQ retry; update attempts/error
    await this.prisma.notification.update({
      where: { id: row.id },
      data: { attempts, lastError: result.result.error ?? 'delivery_failed' },
    });
    throw new Error(result.result.error ?? 'delivery_failed');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) await closeWorkerGracefully(this.worker);
    await this.connection?.quit();
  }
}
