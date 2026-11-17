/**
 * Channel abstraction: WhatsApp today, Instagram and Facebook later.
 * One connector per channel behind a single interface, so the webhook and
 * pipeline layers never depend on a specific provider.
 */
export type ChannelName = 'whatsapp' | 'instagram' | 'facebook';

/** Normalized inbound message, identical shape for every channel. */
export interface InboundEvent {
  channel: ChannelName;
  /** Provider account that received the message (maps to a tenant via tenant_channels). */
  accountRef: string;
  /** Provider's message id — used for dedupe. */
  providerMessageId: string;
  /** End-user identifier on that channel (wa phone, ig/fb psid). */
  senderRef: string;
  text?: string;
  mediaUrl?: string;
  raw: Record<string, unknown>;
  receivedAt: string;
}

export interface OutboundMessage {
  accountRef: string;
  to: string;
  text: string;
}

export interface WebhookVerificationResult {
  ok: boolean;
  /** Meta-style hub challenge to echo back when verification succeeds. */
  challenge?: string;
}

export interface ChannelConnector {
  readonly channel: ChannelName;

  /** GET /webhooks/:channel — ownership proof before Meta delivers events. */
  verifyWebhook(query: Record<string, string>): WebhookVerificationResult;

  /** TODO(channels): normalize a provider payload into InboundEvent[]. */
  parseInbound(payload: unknown): InboundEvent[];

  /** TODO(channels): send an outbound message via the provider API. */
  send(message: OutboundMessage): Promise<void>;
}
