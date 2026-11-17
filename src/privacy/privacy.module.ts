import { Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { REDIS_CONNECTION } from '../queue/inbound-queue.producer';
import { PrivacyController } from './privacy.controller';
import { PrivacyService } from './privacy.service';

const RETENTION_QUEUE = 'retention-cleanup';

@Module({
  controllers: [PrivacyController],
  providers: [PrivacyService],
  exports: [PrivacyService],
})
export class PrivacyModule implements OnModuleInit, OnModuleDestroy {
  private queue?: Queue;
  private worker?: Worker;
  private conn?: Redis;
  constructor(
    @Inject(REDIS_CONNECTION) private readonly shared: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly privacy: PrivacyService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      this.conn = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
      this.queue = new Queue(RETENTION_QUEUE, { connection: this.shared, prefix: `murshid:${this.env.NODE_ENV}` });
      this.worker = new Worker(RETENTION_QUEUE, async () => this.privacy.cleanupRetention(), {
        connection: this.conn,
        prefix: `murshid:${this.env.NODE_ENV}`,
      });
      await this.queue.add('cleanup', {}, { repeat: { every: 24 * 60 * 60 * 1000 }, jobId: 'retention-daily', removeOnComplete: 10, removeOnFail: 10 });
    } catch {
      // best-effort in environments without redis
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.conn?.quit();
  }
}
