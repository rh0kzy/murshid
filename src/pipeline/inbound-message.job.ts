import type { ChannelName } from '../channels/channel-connector.interface';

/**
 * Payload enqueued by the webhook handler and consumed by the pipeline.
 * Kept provider-agnostic; the raw provider payload travels with it so the
 * channel connector can normalize it inside the worker, never in the
 * request path.
 */
export interface InboundMessageJob {
  /** Resolved tenant, if the webhook could map accountRef → tenant. TODO(webhooks). */
  tenantId: string | null;
  channel: ChannelName;
  /** Provider account that received the message. */
  accountRef: string;
  /** Provider's message id — the dedupe key (unique index on messages). */
  providerMessageId: string;
  senderRef: string;
  text?: string;
  mediaUrl?: string;
  /** Untouched provider payload, for audit and for channel parsing in the worker. */
  rawPayload: Record<string, unknown>;
  receivedAt: string;
  /** Conversation correlation, if the webhook could resolve it. TODO(conversations). */
  conversationId?: string;
}
