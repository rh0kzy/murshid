import type { ChannelName } from '../channels/channel-connector.interface';

/**
 * Webhook envelope job: what the HTTP handler enqueues. Deliberately raw —
 * parsing, tenant resolution, dedupe and persistence all happen in the
 * consumer (no processing in the request path).
 */
export interface WebhookEnvelopeJob {
  channel: ChannelName;
  /** Untouched provider payload (after signature verification). */
  rawPayload: Record<string, unknown>;
  receivedAt: string;
}
