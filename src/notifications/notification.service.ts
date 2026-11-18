import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { logger } from '../common/logger';
import { maskPhoneNumber } from '../common/pii';
import { isInQuietHours, resolveAlertConfig } from '../alerts/alert.config';
import { renderAlert } from '../alerts/alert-renderer';
import type { AlertContext, AlertTrigger } from '../alerts/alert.types';
import { NOTIFICATIONS_QUEUE, type NotificationJob } from './notification.types';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { Inject } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { REDIS_CONNECTION } from '../queue/inbound-queue.producer';
import { MAX_JOB_ATTEMPTS } from '../common/queue-reliability';

export interface TriggerDecision {
  trigger: AlertTrigger;
  dedupeKey: string;
  urgent: boolean;
}

@Injectable()
export class NotificationService {
  private readonly queue: Queue<NotificationJob>;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CONNECTION) connection: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.queue = new Queue<NotificationJob>(NOTIFICATIONS_QUEUE, {
      connection,
      prefix: `murshid:${env.NODE_ENV}`,
    });
  }

  buildDedupeKey(tenantId: string, leadId: string | undefined, trigger: AlertTrigger, reasonFamily?: string): string {
    const fam = reasonFamily ?? trigger;
    return `${tenantId}:${leadId ?? 'no-lead'}:${trigger}:${fam}`;
  }

  async shouldDedupe(tenantId: string, dedupeKey: string, cooldownMinutes: number): Promise<boolean> {
    if (cooldownMinutes <= 0) return false;
    const since = new Date(Date.now() - cooldownMinutes * 60_000);
    const existing = await this.prisma.notification.findFirst({
      where: {
        tenantId,
        dedupeKey,
        queuedAt: { gte: since },
        status: { in: ['queued', 'sent', 'skipped'] },
      },
      select: { id: true },
    });
    return Boolean(existing);
  }

  async scheduleForContext(
    ctx: AlertContext,
    options: { cooldownMinutes?: number } = {},
  ): Promise<string[]> {
    try {
      const tenant = await this.prisma.tenant.findUnique({ where: { id: ctx.tenantId } });
      if (!tenant) return [];
      const alertConfig = resolveAlertConfig(tenant.alertConfig ?? tenant.escalation, tenant.timezone);
      const rendered = renderAlert(ctx);
      const dedupeKey = this.buildDedupeKey(ctx.tenantId, ctx.lead?.id, ctx.trigger, ctx.handoffReason ?? ctx.why);
      const cooldown = options.cooldownMinutes ?? alertConfig.cooldownMinutes;
      if (await this.shouldDedupe(ctx.tenantId, dedupeKey, cooldown)) {
        logger.info({ msg: 'alert deduped', tenantId: ctx.tenantId, trigger: ctx.trigger });
        return [];
      }

      const urgent = Boolean(ctx.urgent || ctx.explicitHumanRequest || ctx.trigger === 'lead_hot');
      const quiet = isInQuietHours(alertConfig.quietHours, new Date());
      const bypass = urgent && alertConfig.bypassQuietHoursForUrgent;
      const defer = quiet && !bypass;

      const ids: string[] = [];
      for (const channel of alertConfig.channelPreferences) {
        const status: 'queued' | 'skipped' = 'queued';
        const row = await this.prisma.notification.create({
          data: {
            tenantId: ctx.tenantId,
            leadId: ctx.lead?.id,
            conversationId: ctx.conversationId,
            handoffId: ctx.handoffId,
            channel,
            trigger: ctx.trigger,
            dedupeKey,
            status,
            payload: {
              rendered: { subject: rendered.subject, text: rendered.text, templateParams: rendered.templateParams, waMeLink: rendered.waMeLink },
              why: ctx.why,
              deferQuietHours: defer,
              agent: alertConfig.agent,
              whatsappTemplate: alertConfig.whatsappTemplate,
              lastMessageGist: ctx.lastMessageGist,
              customerPhoneMasked: maskPhoneNumber(ctx.customerPhone ?? ctx.lead?.phone),
              customerName: ctx.customerName ?? ctx.lead?.name,
              leadScore: ctx.lead?.score,
              leadReasons: ctx.lead?.scoreReasons,
              urgent,
            } as object,
          },
        });
        ids.push(row.id);
        if (!defer) {
          await this.queue.add('notify', { notificationId: row.id, tenantId: ctx.tenantId }, {
            jobId: `notif-${row.id}`,
            attempts: MAX_JOB_ATTEMPTS,
            backoff: { type: 'exponential', delay: 5_000 },
            removeOnComplete: 500,
            removeOnFail: 1000,
          });
        } else {
          // Queued but deferred: a periodic sweep can enqueue later; we still record queued state.
          // For simplicity, schedule delayed delivery to end-ish by re-enqueuing after 15m checks not implemented;
          // mark payload with defer flag - worker/cleanup can requeue. Minimal: enqueue with delay 15m and let worker recheck.
          await this.queue.add('notify', { notificationId: row.id, tenantId: ctx.tenantId }, {
            jobId: `notif-${row.id}`,
            delay: 15 * 60_000,
            attempts: MAX_JOB_ATTEMPTS,
            backoff: { type: 'exponential', delay: 5_000 },
            removeOnComplete: 500,
            removeOnFail: 1000,
          });
        }
      }
      return ids;
    } catch (error) {
      logger.error({ msg: 'alert scheduling failed (non-fatal)', reason: String((error as Error).message).slice(0, 200) });
      return [];
    }
  }

  /** M7: retry a deferred notification later without burning BullMQ attempts. */
  async reschedule(notificationId: string, delayMs: number): Promise<void> {
    await this.queue.add(
      'notify',
      { notificationId, tenantId: notificationId.split(':')[0] ?? '' },
      {
        jobId: `notif-${notificationId}`,
        delay: Math.max(1_000, delayMs),
        attempts: MAX_JOB_ATTEMPTS,
        removeOnComplete: 500,
        removeOnFail: 1_000,
      },
    );
  }

  async closeQueue(): Promise<void> {
    await this.queue.close();
  }
}
