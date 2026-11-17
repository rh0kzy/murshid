import type { ChannelName, InboundEventType } from '../channels/channel-connector.interface';

/** Conversations = one thread per (tenant, channel, end user). */
export interface ConversationRecord {
  id: string;
  tenantId: string;
  channel: ChannelName;
  channelContactRef: string;
  language?: string;
  status: ConversationStatusValue;
  /** Rolling short summary maintained by the reply engine. */
  summary?: string;
  /** Extracted lead entities persisted across turns. */
  entities?: Record<string, unknown>;
  optOutAt?: Date;
  unclearTurns?: number;
  /** Anchor of the 24-hour customer service window (last inbound message). */
  lastInboundAt?: Date;
}

export type ConversationStatusValue = 'open' | 'waiting_human' | 'handed_off' | 'closed';

export interface ConversationState {
  id: string;
  tenantId: string;
  channel: ChannelName;
  channelContactRef: string;
  language?: string;
  status: ConversationStatusValue;
  summary?: string;
  entities?: Record<string, unknown>;
  optOutAt?: Date;
  unclearTurns: number;
  lastInboundAt?: Date;
}

/** Minimal message shape used to rebuild conversation memory for prompts. */
export interface ConversationMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  type: InboundEventType;
  body?: string;
  providerMessageId?: string;
  createdAt: Date;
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
