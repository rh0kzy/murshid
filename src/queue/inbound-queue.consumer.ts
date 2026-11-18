import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { QueueEvents, Worker } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { logger } from '../common/logger';
import { correlation } from '../common/correlation';
import { maskPhoneNumber, safeMessageRef } from '../common/pii';
import { ChannelRegistry } from '../channels/channel.registry';
import type { InboundEvent, StatusEvent } from '../channels/channel-connector.interface';
import { TenantsService } from '../tenants/tenants.service';
import { ConversationsService } from '../conversations/conversations.service';
import { UsageService } from '../usage/usage.service';
import { PrismaService } from '../common/prisma.service';
import { resolveAlertConfig } from '../alerts/alert.config';
import type { WebhookEnvelopeJob } from './webhook-envelope.job';
import { INBOUND_QUEUE, REDIS_CONNECTION } from './inbound-queue.producer';
import { DEFAULT_REPLY_CONFIG } from '../reply/reply.config';
import { ReplyTurnProducer } from './reply-turn.producer';
import { DeadLetterQueueService } from '../common/dead-letter.service';
import { closeWorkerGracefully } from '../common/queue-reliability';

/**
 * Consumer for the `inbound` queue. Per webhook envelope:
 *
 *   parse (channel connector) → status receipts applied → for each message:
 *   tenant resolution (phone_number_id → tenant_channels) → persistence with
 *   wamid dedupe → usage counters → mark-as-read (best effort) → pipeline.
 *
 * Unknown phone_number_id: warn + drop safely (no crash, no cross-tenant
 * fallback). Meta retries webhooks: duplicates are absorbed by the unique
 * constraint on messages.provider_message_id.
 */
@Injectable()
export class InboundQueueConsumer implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker<WebhookEnvelopeJob>;
  private queueEvents?: QueueEvents;
  private workerConnection?: Redis;

  constructor(
    @Inject(REDIS_CONNECTION) private readonly connection: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly channels: ChannelRegistry,
    private readonly tenants: TenantsService,
    private readonly conversations: ConversationsService,
    private readonly usage: UsageService,
    private readonly turns: ReplyTurnProducer,
    private readonly prisma: PrismaService,
    private readonly deadLetter?: DeadLetterQueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Workers need a dedicated connection: BullMQ issues blocking commands.
    this.workerConnection = new Redis(this.env.REDIS_URL, {
      maxRetriesPerRequest: null,
    });
    this.queueEvents = new QueueEvents(INBOUND_QUEUE, {
      connection: new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null }),
      prefix: `murshid:${this.env.NODE_ENV}`,
    });

    this.worker = new Worker<WebhookEnvelopeJob>(
      INBOUND_QUEUE,
      async (job) =>
        correlation.run(
          { requestId: `job-${job.id ?? crypto.randomUUID()}` },
          async () => {
            logger.info({ msg: 'processing webhook envelope', jobId: job.id });
            await this.processEnvelope(job.data);
          },
        ),
      {
        connection: this.workerConnection,
        prefix: `murshid:${this.env.NODE_ENV}`,
        concurrency: 5,
      },
    );

    this.worker.on('failed', (job, error) => {
      logger.error({
        msg: 'inbound job failed',
        jobId: job?.id,
        error: error.message,
      });
      if (job) void this.deadLetter?.record(INBOUND_QUEUE, job as never, error);
    });
    this.worker.on('completed', (job) => {
      logger.debug({ msg: 'inbound job completed', jobId: job.id });
    });
  }

  /** Visible for tests; BullMQ calls it via the worker above. */
  async processEnvelope(job: WebhookEnvelopeJob): Promise<void> {
    const connector = this.channels.get(job.channel);
    const { messages, statuses } = connector.parseInbound(job.rawPayload);

    for (const status of statuses) {
      await this.applyStatus(job.channel, status);
    }
    for (const message of messages) {
      await this.processMessage(job.channel, message);
    }
  }

  /** Apply a delivery receipt to the outbound message we previously sent. */
  private async applyStatus(channel: StatusEvent['channel'], status: StatusEvent): Promise<void> {
    // Statuses carry no tenant routing; the outbound row is found globally
    // by its wamid but the update is tenant-guarded via the row we resolve.
    const known = await this.conversations.resolveTenantByOutboundProviderId(
      status.providerMessageId,
    );
    if (!known) {
      logger.warn({
        msg: 'status update for unknown outbound message, dropping',
        messageRef: safeMessageRef(status.providerMessageId),
        status: status.status,
      });
      return;
    }
    return correlation.run(
      { requestId: correlation.get()?.requestId ?? 'status', tenantId: known.tenantId },
      async () => {
        const updated = await this.conversations.updateOutboundStatus(
          known.tenantId,
          status.providerMessageId,
          status.status,
          status.failureReason,
        );
        logger.info({
          msg: 'outbound status updated',
          tenantId: known.tenantId,
          messageRef: safeMessageRef(status.providerMessageId),
          status: status.status,
          applied: updated,
        });
      },
    );
  }

  /** Tenant resolution + persistence + pipeline for one inbound message. */
  private async processMessage(channel: InboundEvent['channel'], event: InboundEvent): Promise<void> {
    // Tenant routing: the phone_number_id MUST exist in tenant_channels.
    const tenant = await this.tenants.findByChannelAccountRef(channel, event.accountRef);
    if (!tenant) {
      logger.warn({
        msg: 'unknown phone_number_id, message dropped safely',
        channel,
        accountRef: event.accountRef,
        messageRef: safeMessageRef(event.providerMessageId),
      });
      return;
    }

    return correlation.run(
      { requestId: correlation.get()?.requestId ?? 'msg', tenantId: tenant.id },
      async () => {
        // Optional agent WhatsApp command (tenant flag, default off): "resume"/"استئناف"
        // from the configured agent number resumes the most recent handed-off conversation.
        if (await this.tryAgentResumeCommand(tenant.id, event)) {
          return;
        }

        const { conversation, createdConversation } = await this.conversations.findOrCreateByContact(
          tenant.id,
          channel,
          event.senderRef,
        );

        const persisted = await this.conversations.appendMessage(tenant.id, conversation.id, {
          direction: 'inbound',
          channel,
          type: event.type,
          providerMessageId: event.providerMessageId,
          body: event.text,
          mediaId: event.mediaId,
          mediaMimeType: event.mediaMimeType,
        });

        if (!persisted.wasCreated) {
          // Same wamid already persisted (Meta retry) — harmlessly absorb.
          logger.info({
            msg: 'duplicate inbound message absorbed (webhook retry)',
            tenantId: tenant.id,
            messageRef: safeMessageRef(event.providerMessageId),
          });
          return;
        }

        await this.usage.record(tenant.id, { kind: 'message', conversationId: conversation.id });
        if (createdConversation) {
          await this.usage.record(tenant.id, { kind: 'conversation', conversationId: conversation.id });
        }

        // Best effort; a failed read receipt must not stop the pipeline.
        await this.channels
          .get(channel)
          .markAsRead({
            tenantId: tenant.id,
            accountRef: event.accountRef,
            providerMessageId: event.providerMessageId,
          })
          .catch(() => undefined);

        logger.info({
          msg: 'inbound message persisted, scheduling debounced reply turn',
          tenantId: tenant.id,
          conversationId: conversation.id,
          type: event.type,
          senderRef: maskPhoneNumber(event.senderRef),
          messageRef: safeMessageRef(event.providerMessageId),
        });
        const settings = await this.tenants.getReplySettings(tenant.id);
        const delayMs = settings?.replyConfig.debounceMs ?? DEFAULT_REPLY_CONFIG.debounceMs;
        await this.turns.schedule(
          {
            tenantId: tenant.id,
            conversationId: conversation.id,
            channel,
            accountRef: event.accountRef,
            senderRef: event.senderRef,
            latestMessageId: persisted.message.id,
          },
          delayMs,
        );
      },
    );
  }

  private async tryAgentResumeCommand(tenantId: string, event: InboundEvent): Promise<boolean> {
    try {
      const tenantRow = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
      if (!tenantRow) return false;
      const alertCfg = resolveAlertConfig(tenantRow.alertConfig ?? tenantRow.escalation, tenantRow.timezone);
      if (!alertCfg.agentWhatsAppCommandsEnabled) return false;
      const agentNumber = alertCfg.agent.whatsappNumber?.replace(/[^\d+]/g, '');
      const sender = event.senderRef.replace(/[^\d+]/g, '');
      if (!agentNumber || !sender || agentNumber !== sender) return false;
      const text = (event.text ?? '').trim().toLowerCase();
      if (text !== 'resume' && text !== 'استئناف') return false;

      const handoff = await this.prisma.handoff.findFirst({
        where: { tenantId, status: { in: ['open', 'acknowledged'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (!handoff) {
        logger.info({ msg: 'agent resume command ignored: no open handoff', tenantId });
        return true;
      }
      await this.conversations.resume(tenantId, handoff.conversationId);
      await this.prisma.handoff.update({ where: { id: handoff.id }, data: { status: 'resolved', resolvedAt: new Date() } }).catch(() => undefined);
      logger.info({ msg: 'agent resume command applied', tenantId, conversationId: handoff.conversationId, handoffId: handoff.id });
      return true;
    } catch (error) {
      logger.warn({ msg: 'agent resume command handling failed (non-fatal)', reason: String((error as Error).message).slice(0, 160) });
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) await closeWorkerGracefully(this.worker);
    await this.queueEvents?.close();
    await this.workerConnection?.quit();
  }
}
