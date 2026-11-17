import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { QueueEvents, Worker } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { logger } from '../common/logger';
import { correlation } from '../common/correlation';
import type { InboundMessageJob } from '../pipeline/inbound-message.job';
import { PipelineOrchestrator } from '../pipeline/pipeline.orchestrator';
import { INBOUND_QUEUE, REDIS_CONNECTION } from './inbound-queue.producer';

/**
 * Consumer for the `inbound` queue. Runs the ordered pipeline per message.
 * Deliberately empty of business logic: the pipeline steps are skeletons.
 */
@Injectable()
export class InboundQueueConsumer implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker<InboundMessageJob>;
  private queueEvents?: QueueEvents;
  private workerConnection?: Redis;

  constructor(
    @Inject(REDIS_CONNECTION) private readonly connection: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly pipeline: PipelineOrchestrator,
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

    this.worker = new Worker<InboundMessageJob>(
      INBOUND_QUEUE,
      async (job) => {
        const payload = job.data;
        // Tenant-scoped logging for the whole job execution.
        return correlation.run(
          {
            requestId: `job-${job.id ?? crypto.randomUUID()}`,
            tenantId: payload.tenantId ?? undefined,
            conversationId: payload.conversationId,
          },
          async () => {
            logger.info({ msg: 'processing inbound message', jobId: job.id });
            await this.pipeline.process(payload);
          },
        );
      },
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
    });
    this.worker.on('completed', (job) => {
      logger.debug({ msg: 'inbound job completed', jobId: job.id });
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queueEvents?.close();
    await this.workerConnection?.quit();
  }
}
