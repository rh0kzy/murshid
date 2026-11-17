import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { WebhookExceptionFilter } from './webhook-exception.filter';
import { WebhooksController } from './webhooks.controller';

@Module({
  imports: [ChannelsModule],
  controllers: [WebhooksController],
  providers: [WebhookExceptionFilter],
})
export class WebhooksModule {}
