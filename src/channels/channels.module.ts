import { Module } from '@nestjs/common';
import { ChannelRegistry } from './channel.registry';
import { FacebookConnector } from './facebook.connector';
import { InstagramConnector } from './instagram.connector';
import { WhatsAppConnector } from './whatsapp.connector';
import { WhatsAppGraphClient } from './whatsapp-graph.client';

@Module({
  providers: [WhatsAppGraphClient, WhatsAppConnector, InstagramConnector, FacebookConnector, ChannelRegistry],
  exports: [ChannelRegistry, WhatsAppConnector],
})
export class ChannelsModule {}
