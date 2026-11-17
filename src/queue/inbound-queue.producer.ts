import type { OnModuleDestroy } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import type { InboundMessageJob } from '../pipeline/inbound-message.job';

export const INBOUND_QUEUE = 'inbound';
export const REDIS_CONNECTION = 'REDIS_CONNECTION';

/**
 * BullMQ producer. Webhook handlers only do validation and enqueue here;
 * every heavy step (dedupe, transcription, LLM...) happens in the consumer.
 */
@Injectable()
export class InboundQueueProducer implements OnModuleDestroy {
  private readonly queue: Queue<InboundMessageJob>;

  constructor(@Inject(REDIS_CONNECTION) connection: Redis, @Inject(ENV) env: Env) {
    this.queue = new Queue<InboundMessageJob>(INBOUND_QUEUE, {
      connection,
      prefix: `murshid:${env.NODE_ENV}`,
    });
  }

  async enqueueInboundMessage(job: InboundMessageJob): Promise<string> {
    const created = await this.queue.add('inbound-message', job, {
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
