import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { TenantsModule } from '../tenants/tenants.module';
import { NotificationService } from './notification.service';
import { NotificationsConsumer } from './notifications.consumer';
import { NotificationDeliveryService } from './delivery/notification-delivery.service';
import { WhatsAppAgentDeliveryChannel } from './delivery/whatsapp-agent.channel';
import { EmailDeliveryChannel } from './delivery/email.channel';
import { LogDeliveryChannel } from './delivery/log.channel';

@Module({
  imports: [ChannelsModule, ConversationsModule, TenantsModule],
  providers: [
    NotificationService,
    NotificationsConsumer,
    NotificationDeliveryService,
    WhatsAppAgentDeliveryChannel,
    EmailDeliveryChannel,
    LogDeliveryChannel,
  ],
  exports: [NotificationService],
})
export class NotificationsModule {}
