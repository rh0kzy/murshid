import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import type { Message } from '@prisma/client';
import { QueueEvents, Worker } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { logger } from '../common/logger';
import { correlation } from '../common/correlation';
import { PrismaService } from '../common/prisma.service';
import { maskPhoneNumber } from '../common/pii';
import type { InboundEvent, InboundEventType } from '../channels/channel-connector.interface';
import { ConversationsService } from '../conversations/conversations.service';
import { TenantsService } from '../tenants/tenants.service';
import { PipelineOrchestrator } from '../pipeline/pipeline.orchestrator';
import type { PipelineContext } from '../pipeline/pipeline-step.interface';
import { REDIS_CONNECTION } from './inbound-queue.producer';
import { DeadLetterQueueService } from '../common/dead-letter.service';
import { closeWorkerGracefully } from '../common/queue-reliability';
import type { ReplyTurnJob } from './reply-turn.job';
import { REPLY_TURN_QUEUE, ReplyTurnProducer } from './reply-turn.producer';

const MAX_DEBOUNCE_ROUNDS = 8;

/**
 * Debounced reply-turn worker.
 *
 * Rapid customer messages must produce ONE reply. Each inbound message
 * schedules a turn; when the job fires the worker:
 *   1. re-reads the newest unclaimed inbound message,
 *   2. waits (re-schedules) while it is younger than the tenant debounce,
 *   3. claims all pending inbound rows atomically under a Postgres advisory
 *      lock per conversation (no two workers can answer the same burst),
 *   4. runs the ordered reply pipeline once for the whole burst.
 *
 * Messages that arrive while a turn is being processed are picked up by a
 * fresh turn scheduled at the end.
 */
@Injectable()
export class ReplyTurnConsumer implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker<ReplyTurnJob>;
  private queueEvents?: QueueEvents;
  private workerConnection?: Redis;

  constructor(
    @Inject(REDIS_CONNECTION) private readonly connection: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
    private readonly conversations: ConversationsService,
    private readonly pipeline: PipelineOrchestrator,
    private readonly producer: ReplyTurnProducer,
    private readonly deadLetter?: DeadLetterQueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.workerConnection = new Redis(this.env.REDIS_URL, {
      maxRetriesPerRequest: null,
    });
    this.queueEvents = new QueueEvents(REPLY_TURN_QUEUE, {
      connection: new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null }),
      prefix: `murshid:${this.env.NODE_ENV}`,
    });

    this.worker = new Worker<ReplyTurnJob>(
      REPLY_TURN_QUEUE,
      async (job) =>
        correlation.run(
          { requestId: `turn-${job.id ?? crypto.randomUUID()}`, tenantId: job.data.tenantId },
          async () => {
            await this.processTurn(job.data, job.id ?? `${job.data.latestMessageId}`);
          },
        ),
      {
        connection: this.workerConnection,
        prefix: `murshid:${this.env.NODE_ENV}`,
        // One turn at a time per process; the advisory lock protects across
        // instances if the app is scaled horizontally.
        concurrency: 1,
      },
    );

    this.worker.on('failed', (job, error) => {
      logger.error({
        msg: 'reply turn failed',
        jobId: job?.id,
        conversationId: job?.data.conversationId,
        error: error.message.slice(0, 200),
      });
      if (job) void this.deadLetter?.record(REPLY_TURN_QUEUE, job as never, error);
    });
  }

  /** Visible for tests. */
  async processTurn(job: ReplyTurnJob, turnId: string): Promise<void> {
    const [state, tenant] = await Promise.all([
      this.conversations.getState(job.tenantId, job.conversationId),
      this.tenants.getReplySettings(job.tenantId),
    ]);
    if (!state || !tenant) {
      logger.warn({ msg: 'reply turn: conversation or tenant vanished, dropping' });
      return;
    }
    const debounceMs = tenant.replyConfig.debounceMs;

    const latest = await this.prisma.message.findFirst({
      where: {
        tenantId: job.tenantId,
        conversationId: job.conversationId,
        direction: 'inbound',
        replyTurnAt: null,
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true },
    });

    // A retried job may have no unclaimed rows but still owns its turn.
    if (!latest) {
      const owned = await this.prisma.message.count({
        where: {
          tenantId: job.tenantId,
          conversationId: job.conversationId,
          direction: 'inbound',
          replyTurnId: turnId,
        },
      });
      if (owned === 0) return;
    }

    if (latest) {
      const remaining = debounceRemainingMs(latest.createdAt, debounceMs, new Date());
      if (remaining > 0) {
        if ((job.round ?? 0) < MAX_DEBOUNCE_ROUNDS) {
          await this.producer.schedule(
            { ...job, latestMessageId: latest.id, round: (job.round ?? 0) + 1 },
            remaining,
          );
          logger.debug({ msg: 'reply turn re-scheduled (debounce)', remaining });
        } else {
          logger.warn({ msg: 'reply turn debounce cap reached, proceeding' });
        }
        if ((job.round ?? 0) < MAX_DEBOUNCE_ROUNDS) return;
      }
    }

    const claimed = await this.claim(job, turnId);
    if (claimed === null) {
      // Advisory lock held elsewhere: try again shortly.
      await this.producer.schedule(
        { ...job, round: (job.round ?? 0) + 1 },
        Math.max(250, Math.min(1_000, debounceMs)),
      );
      return;
    }
    if (claimed.length === 0) return;

    const latestMessage = claimed[claimed.length - 1]!;
    const customerText = claimed
      .map((message) => message.body ?? '')
      .filter(Boolean)
      .join('\n')
      .trim();
    const event: InboundEvent = {
      channel: job.channel,
      accountRef: job.accountRef,
      providerMessageId: latestMessage.providerMessageId ?? job.latestMessageId,
      senderRef: job.senderRef,
      type: (latestMessage.type as InboundEventType) ?? 'text',
      text: customerText || undefined,
      mediaId: latestMessage.mediaId ?? undefined,
      mediaMimeType: latestMessage.mediaMimeType ?? undefined,
      raw: {},
      receivedAt: latestMessage.createdAt.toISOString(),
    };

    const context: PipelineContext = {
      tenantId: job.tenantId,
      conversationId: job.conversationId,
      messageId: latestMessage.id,
      event,
      messages: claimed.map((message) => ({
        id: message.id,
        body: message.body ?? undefined,
        type: message.type as InboundEventType,
        providerMessageId: message.providerMessageId ?? undefined,
        createdAt: message.createdAt,
      })),
    };

    logger.info({
      msg: 'reply turn claimed',
      conversationId: job.conversationId,
      messages: claimed.length,
      senderRef: maskPhoneNumber(job.senderRef),
    });
    await this.pipeline.process(context);

    // Messages that arrived during processing deserve their own turn.
    const pending = await this.prisma.message.count({
      where: {
        tenantId: job.tenantId,
        conversationId: job.conversationId,
        direction: 'inbound',
        replyTurnAt: null,
      },
    });
    if (pending > 0) {
      await this.producer.schedule(
        { ...job, latestMessageId: latestMessage.id, round: (job.round ?? 0) + 1 },
        debounceMs,
      );
    }
  }

  /**
   * Claims every unclaimed inbound message for the conversation inside one
   * transaction guarded by a Postgres advisory lock. `null` = another worker
   * holds the lock and this job must be retried.
   */
  private async claim(job: ReplyTurnJob, turnId: string): Promise<Message[] | null> {
    return this.prisma.$transaction(async (tx) => {
      const locks = await tx.$queryRaw<Array<{ locked: boolean }>>`
        SELECT pg_try_advisory_xact_lock(hashtext(${job.conversationId})) AS locked
      `;
      if (!locks[0]?.locked) return null;

      await tx.message.updateMany({
        where: {
          tenantId: job.tenantId,
          conversationId: job.conversationId,
          direction: 'inbound',
          replyTurnAt: null,
        },
        data: { replyTurnAt: new Date(), replyTurnId: turnId },
      });

      return tx.message.findMany({
        where: {
          tenantId: job.tenantId,
          conversationId: job.conversationId,
          direction: 'inbound',
          replyTurnId: turnId,
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) await closeWorkerGracefully(this.worker);
    await this.queueEvents?.close();
    await this.workerConnection?.quit();
  }
}

/** Milliseconds left in the debounce window (0 = ready to claim). */
export function debounceRemainingMs(
  lastInboundAt: Date,
  debounceMs: number,
  now: Date,
): number {
  if (debounceMs <= 0) return 0;
  const elapsed = now.getTime() - lastInboundAt.getTime();
  return Math.max(0, debounceMs - elapsed);
}
