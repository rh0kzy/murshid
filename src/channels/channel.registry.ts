import { Injectable } from '@nestjs/common';
import type { ChannelConnector, ChannelName } from './channel-connector.interface';
import { FacebookConnector } from './facebook.connector';
import { InstagramConnector } from './instagram.connector';
import { WhatsAppConnector } from './whatsapp.connector';

/**
 * Registry of channel connectors. Adding a channel = add a connector class
 * + register it here. Consumers (webhooks, pipeline) only ever see the
 * ChannelConnector interface.
 */
@Injectable()
export class ChannelRegistry {
  private readonly byChannel: ReadonlyMap<ChannelName, ChannelConnector>;

  constructor(
    whatsapp: WhatsAppConnector,
    instagram: InstagramConnector,
    facebook: FacebookConnector,
  ) {
    this.byChannel = new Map<ChannelName, ChannelConnector>([
      [whatsapp.channel, whatsapp],
      [instagram.channel, instagram],
      [facebook.channel, facebook],
    ]);
  }

  get(channel: ChannelName): ChannelConnector {
    const connector = this.byChannel.get(channel);
    if (!connector) {
      throw new Error(`No channel connector registered for "${channel}"`);
    }
    return connector;
  }
}
