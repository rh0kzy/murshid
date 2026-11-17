import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import type { WebhookEnvelopeJob } from './webhook-envelope.job';

export const INBOUND_QUEUE = 'inbound';
export const REDIS_CONNECTION = 'REDIS_CONNECTION';

/**
 * BullMQ producer. The webhook handler only verifies and enqueues here;
 * everything else (parse, tenant resolution, dedupe, persistence, pipeline)
 * happens in the consumer.
 */
@Injectable()
export class InboundQueueProducer implements OnModuleDestroy {
  private readonly queue: Queue<WebhookEnvelopeJob>;

  constructor(
    @Inject(REDIS_CONNECTION) connection: Redis,
    @Inject(ENV) env: Env,
  ) {
    this.queue = new Queue<WebhookEnvelopeJob>(INBOUND_QUEUE, {
      connection,
      prefix: `murshid:${env.NODE_ENV}`,
    });
  }

  async enqueueWebhookEnvelope(job: WebhookEnvelopeJob): Promise<string> {
    const created = await this.queue.add('webhook-envelope', job, {
      removeOnComplete: 100,
      removeOnFail: 1_000,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2_000 },
    });
    return created.id ?? '';
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
