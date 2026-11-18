import { Inject, Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { REDIS_CONNECTION } from '../queue/inbound-queue.producer';
import { logger } from './logger';
import { buildDeadLetterJob, isFinalAttempt } from './queue-reliability';

export const DEAD_LETTER_QUEUE = 'dead-letter';

/** M7: single bounded DLQ for jobs that exhausted their retries. */
@Injectable()
export class DeadLetterQueueService {
  private readonly queue: Queue<ReturnType<typeof buildDeadLetterJob>>;

  constructor(
    @Inject(REDIS_CONNECTION) connection: Redis,
    @Inject(ENV) env: Env,
  ) {
    this.queue = new Queue(DEAD_LETTER_QUEUE, {
      connection,
      prefix: `murshid:${env.NODE_ENV}`,
    });
  }

  async record(
    source: string,
    job: { id?: string; name?: string; attemptsMade?: number; opts?: { attempts?: number } },
    error: Error,
  ): Promise<void> {
    if (!isFinalAttempt(job)) return;
    const record = buildDeadLetterJob(source, job, error);
    await this.queue.add(DEAD_LETTER_QUEUE, record, {
      jobId: `dlq-${source}-${record.jobId ?? 'unknown'}`,
      attempts: 1,
      removeOnComplete: 1_000,
      removeOnFail: 1_000,
    });
    logger.error({ msg: 'job dead-lettered', source, jobId: record.jobId, reason: record.failedReason });
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
