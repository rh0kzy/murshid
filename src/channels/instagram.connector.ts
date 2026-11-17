import { Injectable } from '@nestjs/common';
import type {
  ChannelConnector,
  InboundEvent,
  OutboundMessage,
  WebhookVerificationResult,
} from './channel-connector.interface';
import { NotImplementedError } from '../common/not-implemented.error';

/**
 * Instagram Messaging connector — skeleton only.
 */
@Injectable()
export class InstagramConnector implements ChannelConnector {
  readonly channel = 'instagram' as const;

  verifyWebhook(_query: Record<string, string>): WebhookVerificationResult {
    // TODO(channels/instagram): same Meta hub challenge pattern as WhatsApp.
    return { ok: false };
  }

  parseInbound(_payload: unknown): InboundEvent[] {
    // TODO(channels/instagram): map messaging payloads to InboundEvent[].
    throw new NotImplementedError('InstagramConnector.parseInbound');
  }

  async send(_message: OutboundMessage): Promise<void> {
    // TODO(channels/instagram): Send API call with tenant credentials.
    throw new NotImplementedError('InstagramConnector.send');
  }
}
