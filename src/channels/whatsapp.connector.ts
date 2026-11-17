import { Injectable } from '@nestjs/common';
import type {
  ChannelConnector,
  InboundEvent,
  OutboundMessage,
  WebhookVerificationResult,
} from './channel-connector.interface';
import { NotImplementedError } from '../common/not-implemented.error';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { Inject } from '@nestjs/common';

/**
 * WhatsApp Cloud API connector — skeleton only. No provider calls yet.
 */
@Injectable()
export class WhatsAppConnector implements ChannelConnector {
  readonly channel = 'whatsapp' as const;

  constructor(@Inject(ENV) private readonly env: Env) {}

  verifyWebhook(query: Record<string, string>): WebhookVerificationResult {
    // Meta sends hub.mode=subscribe, hub.verify_token, hub.challenge.
    if (
      query['hub.mode'] === 'subscribe' &&
      query['hub.verify_token'] &&
      this.env.WHATSAPP_VERIFY_TOKEN &&
      query['hub.verify_token'] === this.env.WHATSAPP_VERIFY_TOKEN
    ) {
      return { ok: true, challenge: query['hub.challenge'] };
    }
    return { ok: false };
  }

  parseInbound(_payload: unknown): InboundEvent[] {
    // TODO(channels/whatsapp): map WhatsApp webhook payload (statuses + messages)
    // into InboundEvent[], ignoring delivery receipts (echoes).
    throw new NotImplementedError('WhatsAppConnector.parseInbound');
  }

  async send(_message: OutboundMessage): Promise<void> {
    // TODO(channels/whatsapp): POST /{phone-number-id}/messages with the
    // tenant's credentials from tenant_channels (encrypted at rest).
    throw new NotImplementedError('WhatsAppConnector.send');
  }
}
