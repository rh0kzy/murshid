import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { QueueEvents, Worker } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { logger } from '../common/logger';
import { correlation } from '../common/correlation';
import { KnowledgeService } from '../knowledge/knowledge.service';
import type { EmbeddingJobPayload } from '../knowledge/knowledge.service.interface';
import { EMBEDDINGS_QUEUE } from './embeddings-queue.producer';
import { REDIS_CONNECTION } from './inbound-queue.producer';
import { DeadLetterQueueService } from '../common/dead-letter.service';
import { closeWorkerGracefully } from '../common/queue-reliability';

/**
 * Embedding worker. Tenant-scoped correlation for every log line; failures
 * retry via BullMQ (3 attempts, exponential). MissingApiKeyError fails fast
 * and is retried later — content hashes stay unchanged so nothing re-embeds
 * once a key appears.
 */
@Injectable()
export class EmbeddingsQueueConsumer implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker<EmbeddingJobPayload>;
  private queueEvents?: QueueEvents;
  private workerConnection?: Redis;

  constructor(
    @Inject(REDIS_CONNECTION) private readonly connection: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly knowledge: KnowledgeService,
    private readonly deadLetter?: DeadLetterQueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.workerConnection = new Redis(this.env.REDIS_URL, {
      maxRetriesPerRequest: null,
    });
    this.queueEvents = new QueueEvents(EMBEDDINGS_QUEUE, {
      connection: new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null }),
      prefix: `murshid:${this.env.NODE_ENV}`,
    });

    this.worker = new Worker<EmbeddingJobPayload>(
      EMBEDDINGS_QUEUE,
      async (job) =>
        correlation.run(
          { requestId: `embed-${job.id ?? crypto.randomUUID()}`, tenantId: job.data.tenantId },
          async () => {
            const { kind, tenantId, id } = job.data;
            logger.info({ msg: 'embedding job start', kind, jobId: job.id });
            const embedded =
              kind === 'listing'
                ? await this.knowledge.embedListing(tenantId, id)
                : await this.knowledge.embedFaqChunk(tenantId, id);
            logger.debug({ msg: 'embedding job done', kind, jobId: job.id, embedded });
            return embedded;
          },
        ),
      {
        connection: this.workerConnection,
        prefix: `murshid:${this.env.NODE_ENV}`,
        concurrency: 2,
      },
    );

    this.worker.on('failed', (job, error) => {
      logger.error({
        msg: 'embedding job failed',
        jobId: job?.id,
        kind: job?.data.kind,
        error: error.message.slice(0, 200),
      });
      if (job) void this.deadLetter?.record(EMBEDDINGS_QUEUE, job as never, error);
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) await closeWorkerGracefully(this.worker);
    await this.queueEvents?.close();
    await this.workerConnection?.quit();
  }
}
