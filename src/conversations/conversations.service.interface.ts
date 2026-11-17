import type { ChannelName } from '../channels/channel-connector.interface';
import type {
  ConversationMessage,
  ConversationRecord,
  ConversationState,
  ConversationStatusValue,
  MessageRecord,
  OutboundMessageInput,
} from './conversations.types';

/** Duration of the Meta free-form messaging window, in hours. */
export const CUSTOMER_SERVICE_WINDOW_HOURS = 24;

/**
 * Pure 24-hour customer service window check: free-form replies are only
 * allowed within 24h after the END USER's last inbound message.
 * Unit-tested in isolation; failure mode is "blocked" (never allow).
 */
export function isWithinCustomerServiceWindow(
  lastInboundAt: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastInboundAt) return false;
  const elapsedMs = now.getTime() - lastInboundAt.getTime();
  // Future timestamps (clock skew) count as inside the window.
  return elapsedMs <= CUSTOMER_SERVICE_WINDOW_HOURS * 60 * 60 * 1000;
}

/**
 * Conversation persistence. All methods take tenantId explicitly — the
 * service must never touch rows of another tenant.
 */
export interface PersistedMessage {
  message: MessageRecord;
  /** False when a message with the same provider id already existed (Meta retry). */
  wasCreated: boolean;
  /** True when this call created the parent conversation (first contact). */
  createdConversation: boolean;
}

export interface ConversationsService {
  /** Find or create the thread for (tenant, channel, contact). */
  findOrCreateByContact(
    tenantId: string,
    channel: ChannelName,
    channelContactRef: string,
  ): Promise<{ conversation: ConversationRecord; createdConversation: boolean }>;

  /**
   * Persist one message. Dedupe by provider_message_id (unique index):
   * a Meta webhook retry returns the EXISTING row instead of failing or
   * duplicating — duplicates must be harmless.
   */
  appendMessage(
    tenantId: string,
    conversationId: string,
    message: Omit<MessageRecord, 'id' | 'conversationId' | 'tenantId'>,
  ): Promise<PersistedMessage>;

  /**
   * Update the delivery status of an outbound message by its provider id
   * (sent/delivered/read/failed from Meta status webhooks).
   * Returns false when the message is unknown (not ours / not persisted).
   */
  updateOutboundStatus(
    tenantId: string,
    providerMessageId: string,
    status: 'sent' | 'delivered' | 'read' | 'failed',
    failureReason?: string,
  ): Promise<boolean>;

  /** Resolve which tenant owns an outbound message by its provider id (status routing). */
  resolveTenantByOutboundProviderId(providerMessageId: string): Promise<{ tenantId: string } | null>;

  /** Record a message we (are about to) send. */
  appendOutboundMessage(
    tenantId: string,
    conversationId: string,
    input: OutboundMessageInput,
  ): Promise<MessageRecord>;

  /** Whether a free-form reply is allowed (24h window since last inbound). */
  getFreeFormWindow(conversationId: string): Promise<{
    allowed: boolean;
    lastInboundAt: Date | null;
  }>;

  /** Tenant-scoped conversation state for the reply engine. */
  getState(tenantId: string, conversationId: string): Promise<ConversationState | null>;

  /** Recent messages in chronological order (both directions, text only). */
  getRecentMessages(
    tenantId: string,
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]>;

  /** Persist rolling summary + merged entities + unclear-turn counter. */
  saveReplyMemory(
    tenantId: string,
    conversationId: string,
    memory: {
      language?: string;
      summary?: string;
      entities?: Record<string, unknown>;
      unclearTurns?: number;
    },
  ): Promise<void>;

  /** Record an opt-out and stop further replies. */
  markOptOut(tenantId: string, conversationId: string): Promise<void>;

  /** Update the conversation lifecycle state (open / handed_off / closed...). */
  setStatus(
    tenantId: string,
    conversationId: string,
    status: ConversationStatusValue,
  ): Promise<void>;

  /** Outbound replies in the last hour (loop protection). */
  countOutboundSince(tenantId: string, conversationId: string, since: Date): Promise<number>;

  /** Human resumes a handed-off conversation (admin route). */
  resume(tenantId: string, conversationId: string): Promise<boolean>;
}
