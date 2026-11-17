/** Conversations = one thread per (tenant, channel, end user). */
export interface ConversationRecord {
  id: string;
  tenantId: string;
  channel: string;
  channelContactRef: string;
  language?: string;
  status: 'open' | 'waiting_human' | 'closed';
}

/** Messages belong to conversations; direction is from the tenant's perspective. */
export interface MessageRecord {
  id: string;
  conversationId: string;
  tenantId: string;
  direction: 'inbound' | 'outbound';
  channel: string;
  providerMessageId?: string;
  language?: string;
  sentiment?: string;
  body?: string;
  /** Reference to the untouched provider payload (S3/blob TODO), not the payload itself. */
  rawPayloadRef?: string;
}
