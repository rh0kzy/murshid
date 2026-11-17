import { Module } from '@nestjs/common';
import { ChannelRegistry } from './channel.registry';
import { FacebookConnector } from './facebook.connector';
import { InstagramConnector } from './instagram.connector';
import { WhatsAppConnector } from './whatsapp.connector';

@Module({
  providers: [WhatsAppConnector, InstagramConnector, FacebookConnector, ChannelRegistry],
  exports: [ChannelRegistry],
})
export class ChannelsModule {}
