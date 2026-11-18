import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { WebhookExceptionFilter } from './webhook-exception.filter';
import { WebhooksController } from './webhooks.controller';
import { WhatsappSignatureService } from './whatsapp-signature.service';
import { WebhookRateLimitService } from './webhook-rate-limit.service';

@Module({
  imports: [ChannelsModule],
  controllers: [WebhooksController],
  providers: [WebhookExceptionFilter, WhatsappSignatureService, WebhookRateLimitService],
})
export class WebhooksModule {}
