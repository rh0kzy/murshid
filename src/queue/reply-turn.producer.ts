import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import type { ReplyTurnJob } from './reply-turn.job';
import { MAX_JOB_ATTEMPTS } from '../common/queue-reliability';
import { REDIS_CONNECTION } from './inbound-queue.producer';

export const REPLY_TURN_QUEUE = 'reply-turn';

/**
 * Schedules debounced reply turns. The inbound webhook path only persists and
 * schedules; the turn worker owns claiming and the reply pipeline.
 */
@Injectable()
export class ReplyTurnProducer implements OnModuleDestroy {
  private readonly queue: Queue<ReplyTurnJob>;

  constructor(
    @Inject(REDIS_CONNECTION) connection: Redis,
    @Inject(ENV) env: Env,
  ) {
    this.queue = new Queue<ReplyTurnJob>(REPLY_TURN_QUEUE, {
      connection,
      prefix: `murshid:${env.NODE_ENV}`,
    });
  }

  async schedule(job: ReplyTurnJob, delayMs: number): Promise<string> {
    const created = await this.queue.add('reply-turn', job, {
      delay: Math.max(0, delayMs),
      jobId: `turn-${job.conversationId}-${job.latestMessageId}`,
      removeOnComplete: 200,
      removeOnFail: 500,
      attempts: MAX_JOB_ATTEMPTS,
      backoff: { type: 'exponential', delay: 2_000 },
    });
    return created.id ?? '';
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
