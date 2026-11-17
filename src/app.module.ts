import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminApiKeyGuard } from './common/auth/admin-api-key.guard';
import { ConfigModule } from './config/config.module';
import { PrismaModule } from './common/prisma.module';
import { QueueModule } from './queue/queue.module';
import { TenantsModule } from './tenants/tenants.module';
import { ChannelsModule } from './channels/channels.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { PipelineModule } from './pipeline/pipeline.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { LlmModule } from './llm/llm.module';
import { ConversationsModule } from './conversations/conversations.module';
import { LeadsModule } from './leads/leads.module';
import { HandoffModule } from './handoff/handoff.module';
import { UsageModule } from './usage/usage.module';
import { HealthModule } from './health/health.module';
import { ListingsModule } from './listings/listings.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrivacyModule } from './privacy/privacy.module';
import { MetricsModule } from './metrics/metrics.module';
import { CorrelationMiddleware } from './common/correlation.middleware';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    QueueModule,
    TenantsModule,
    ChannelsModule,
    WebhooksModule,
    PipelineModule,
    KnowledgeModule,
    LlmModule,
    ConversationsModule,
    LeadsModule,
    HandoffModule,
    UsageModule,
    HealthModule,
    ListingsModule,
    NotificationsModule,
    PrivacyModule,
    MetricsModule,
  ],
  providers: [
    // Fail-closed admin authentication for every route that is not @Public().
    { provide: APP_GUARD, useClass: AdminApiKeyGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationMiddleware).forRoutes('*');
  }
}
