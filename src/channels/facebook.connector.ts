import { Injectable } from '@nestjs/common';
import type {
  ChannelConnector,
  ChannelInboundResult,
  OutboundMessage,
  OutboundSendResult,
  WebhookVerificationResult,
} from './channel-connector.interface';
import { NotImplementedError } from '../common/not-implemented.error';

/**
 * Facebook Messenger connector — skeleton only.
 */
@Injectable()
export class FacebookConnector implements ChannelConnector {
  readonly channel = 'facebook' as const;

  verifyWebhook(_query: Record<string, string>): WebhookVerificationResult {
    // TODO(channels/facebook): same Meta hub challenge pattern as WhatsApp.
    return { ok: false };
  }

  parseInbound(_payload: unknown): ChannelInboundResult {
    // TODO(channels/facebook): map messaging payloads to InboundEvent[].
    throw new NotImplementedError('FacebookConnector.parseInbound');
  }

  async send(_message: OutboundMessage): Promise<OutboundSendResult> {
    // TODO(channels/facebook): Send API call with tenant credentials.
    throw new NotImplementedError('FacebookConnector.send');
  }

  async markAsRead(_params: {
    tenantId: string;
    accountRef: string;
    providerMessageId: string;
  }): Promise<void> {
    // TODO(channels/facebook).
    throw new NotImplementedError('FacebookConnector.markAsRead');
  }
}
