/**
 * Channel abstraction: WhatsApp today, Instagram and Facebook later.
 * One connector per channel behind a single interface, so the webhook and
 * pipeline layers never depend on a specific provider.
 */
export type ChannelName = 'whatsapp' | 'instagram' | 'facebook';

/** What arrived, normalized across channels. */
export type InboundEventType = 'text' | 'audio' | 'image' | 'interactive' | 'location' | 'unsupported';

/** Normalized inbound message, identical shape for every channel. */
export interface InboundEvent {
  channel: ChannelName;
  /** Provider account that received the message (maps to a tenant via tenant_channels). */
  accountRef: string;
  /** Provider's message id — used for dedupe. */
  providerMessageId: string;
  /** End-user identifier on that channel (wa phone, ig/fb psid). */
  senderRef: string;
  type: InboundEventType;
  /** Text body, or image caption when captioned. */
  text?: string;
  /** Provider media id (audio, image) — download happens in the pipeline. */
  mediaId?: string;
  mediaMimeType?: string;
  /** Lat/lng when the user shared a location. */
  location?: { latitude: number; longitude: number; address?: string };
  raw: Record<string, unknown>;
  receivedAt: string;
}

/** Delivery receipt for a message WE sent. */
export interface StatusEvent {
  channel: ChannelName;
  /** Message id of the outbound message (our Graph API response id). */
  providerMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  /** Human-readable reason on failure (e.g. 131047 re-engagement). */
  failureReason?: string;
  timestamp?: string;
}

/** Result of normalizing one webhook payload. */
export interface ChannelInboundResult {
  messages: InboundEvent[];
  statuses: StatusEvent[];
}

export interface OutboundMessage {
  /** Tenant owning the channel credentials (encryption at rest). */
  tenantId: string;
  /** Provider account that sends (WhatsApp phone number id). */
  accountRef: string;
  /** End-user identifier on that channel. */
  to: string;
  text: string;
}

export interface OutboundSendResult {
  /** Provider message id returned by the API (used for status tracking). */
  providerMessageId?: string;
}

export interface WebhookVerificationResult {
  ok: boolean;
  /** Meta-style hub challenge to echo back exactly as received (plain text). */
  challenge?: string;
}

export interface ChannelConnector {
  readonly channel: ChannelName;

  /** GET /webhooks/:channel — ownership proof before Meta delivers events. */
  verifyWebhook(query: Record<string, string>): WebhookVerificationResult;

  /** Normalize a provider payload into messages + status receipts. */
  parseInbound(payload: unknown): ChannelInboundResult;

  /** Send a free-form text message via the provider API. */
  send(message: OutboundMessage): Promise<OutboundSendResult>;

  /** Best-effort read receipt for an inbound message. */
  markAsRead(params: { tenantId: string; accountRef: string; providerMessageId: string }): Promise<void>;
}
