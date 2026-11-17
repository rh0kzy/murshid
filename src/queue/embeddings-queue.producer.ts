import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import type { EmbeddingJobPayload } from '../knowledge/knowledge.service.interface';
import { REDIS_CONNECTION } from './inbound-queue.producer';

export const EMBEDDINGS_QUEUE = 'embeddings';

/**
 * Embedding jobs. The request path (listing CRUD/import) only enqueues;
 * the actual provider calls + DB writes happen in the worker.
 */
@Injectable()
export class EmbeddingsQueueProducer implements OnModuleDestroy {
  private readonly queue: Queue<EmbeddingJobPayload>;

  constructor(
    @Inject(REDIS_CONNECTION) connection: Redis,
    @Inject(ENV) env: Env,
  ) {
    this.queue = new Queue<EmbeddingJobPayload>(EMBEDDINGS_QUEUE, {
      connection,
      prefix: `murshid:${env.NODE_ENV}`,
    });
  }

  async enqueueEmbedding(payload: EmbeddingJobPayload): Promise<string> {
    const created = await this.queue.add('embed', payload, {
      removeOnComplete: 500,
      removeOnFail: 1_000,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
    });
    return created.id ?? '';
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
