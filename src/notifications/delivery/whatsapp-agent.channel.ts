import { Injectable } from '@nestjs/common';
import { ChannelRegistry } from '../../channels/channel.registry';
import { ConversationsService } from '../../conversations/conversations.service';
import { TenantsService } from '../../tenants/tenants.service';
import { WhatsAppConnector } from '../../channels/whatsapp.connector';
import { logger } from '../../common/logger';
import type { AgentDeliveryInput, AgentDeliveryResult } from './delivery.types';

@Injectable()
export class WhatsAppAgentDeliveryChannel {
  constructor(
    private readonly channels: ChannelRegistry,
    private readonly conversations: ConversationsService,
    private readonly tenants: TenantsService,
    private readonly whatsapp: WhatsAppConnector,
  ) {}

  async send(input: AgentDeliveryInput): Promise<AgentDeliveryResult> {
    const agentNumber = input.agentWhatsappNumber || input.to;
    if (!agentNumber) return { ok: false, skipped: true, skipReason: 'no_agent_whatsapp_number' };

    const channelConfig = await this.tenants.getChannelConfig(input.tenantId, 'whatsapp');
    if (!channelConfig || channelConfig.status !== 'connected') {
      return { ok: false, skipped: true, skipReason: 'whatsapp_channel_not_connected' };
    }

    const contact = await this.conversations.findOrCreateByContact(
      input.tenantId,
      'whatsapp',
      agentNumber,
    );
    const window = await this.conversations.getFreeFormWindow(contact.conversation.id);

    try {
      if (window.allowed) {
        const res = await this.channels.get('whatsapp').send({
          tenantId: input.tenantId,
          accountRef: channelConfig.externalAccountRef,
          to: agentNumber,
          text: input.text,
        });
        return { ok: true, providerMessageId: res.providerMessageId };
      }

      if (!input.template?.name || !input.template?.language) {
        logger.info({ msg: 'whatsapp alert skipped: outside window and no template configured' });
        return { ok: false, skipped: true, skipReason: 'outside_window_no_template' };
      }
      const res = await this.whatsapp.sendTemplate({
        tenantId: input.tenantId,
        accountRef: channelConfig.externalAccountRef,
        to: agentNumber,
        templateName: input.template.name,
        languageCode: input.template.language,
        bodyParams: input.template.params ?? [],
      });
      return { ok: true, providerMessageId: res.providerMessageId };
    } catch (error) {
      const msg = String((error as Error).message).slice(0, 300);
      const err = error as { metaCode?: unknown; code?: unknown; message?: string };
      const code = err.metaCode ?? err.code;
      if (String(msg).includes('131047') || code === 131047 || String(msg).toLowerCase().includes('window')) {
        return { ok: false, skipped: true, skipReason: 'outside_window_send_failed' };
      }
      return { ok: false, error: msg };
    }
  }
}
