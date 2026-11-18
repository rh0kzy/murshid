import { Global, Module, Provider } from '@nestjs/common';
import Redis from 'ioredis';
import { ENV } from '../config/env.token';
import { DeadLetterQueueService } from '../common/dead-letter.service';
import type { Env } from '../config/env.schema';
import { InboundQueueProducer, REDIS_CONNECTION } from './inbound-queue.producer';
import { InboundQueueConsumer } from './inbound-queue.consumer';
import { ReplyTurnProducer } from './reply-turn.producer';
import { ReplyTurnConsumer } from './reply-turn.consumer';
import { EmbeddingsQueueProducer } from './embeddings-queue.producer';
import { EmbeddingsQueueConsumer } from './embeddings-queue.consumer';
import { PipelineModule } from '../pipeline/pipeline.module';
import { ChannelsModule } from '../channels/channels.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { UsageModule } from '../usage/usage.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';

const redisConnectionProvider: Provider = {
  provide: REDIS_CONNECTION,
  useFactory: (env: Env): Redis => new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }),
  inject: [ENV],
};

@Global()
@Module({
  imports: [PipelineModule, ChannelsModule, ConversationsModule, UsageModule, KnowledgeModule],
  providers: [
    redisConnectionProvider,
    DeadLetterQueueService,
    InboundQueueProducer,
    InboundQueueConsumer,
    ReplyTurnProducer,
    ReplyTurnConsumer,
    EmbeddingsQueueProducer,
    EmbeddingsQueueConsumer,
  ],
  exports: [
    InboundQueueProducer,
    InboundQueueConsumer,
    ReplyTurnProducer,
    ReplyTurnConsumer,
    EmbeddingsQueueProducer,
    EmbeddingsQueueConsumer,
    REDIS_CONNECTION,
    DeadLetterQueueService,
  ],
})
export class QueueModule {}
