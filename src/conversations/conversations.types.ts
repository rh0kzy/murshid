import type { ChannelName, InboundEventType } from '../channels/channel-connector.interface';

/** Conversations = one thread per (tenant, channel, end user). */
export interface ConversationRecord {
  id: string;
  tenantId: string;
  channel: ChannelName;
  channelContactRef: string;
  language?: string;
  status: 'open' | 'waiting_human' | 'closed';
  /** Anchor of the 24-hour customer service window (last inbound message). */
  lastInboundAt?: Date;
}

/** Messages belong to conversations; direction is from the tenant's perspective. */
export interface MessageRecord {
  id: string;
  conversationId: string;
  tenantId: string;
  direction: 'inbound' | 'outbound';
  channel: ChannelName;
  type: InboundEventType;
  providerMessageId?: string;
  language?: string;
  sentiment?: string;
  body?: string;
  /** Media reference (voice notes, images) — download happens later. */
  mediaId?: string;
  mediaMimeType?: string;
  /** Reference to the untouched provider payload (S3/blob TODO), not the payload itself. */
  rawPayloadRef?: string;
  /** Outbound delivery lifecycle (null for inbound). */
  deliveryStatus?: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'blocked';
  failureReason?: string;
}

export interface OutboundMessageInput {
  channel: ChannelName;
  type?: InboundEventType;
  providerMessageId?: string;
  body: string;
  deliveryStatus: 'queued' | 'sent' | 'failed' | 'blocked';
  failureReason?: string;
}
