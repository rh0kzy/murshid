import type { ConversationRecord, MessageRecord } from './conversations.types';

/**
 * Conversation persistence. All methods take tenantId explicitly — the
 * service must never touch rows of another tenant.
 */
export interface ConversationsService {
  /** Find or create the thread for (tenant, channel, contact). TODO(conversations). */
  findOrCreateByContact(
    tenantId: string,
    channel: string,
    channelContactRef: string,
  ): Promise<ConversationRecord>;

  /** TODO(conversations): persist one message; used by the dedupe step (provider id unique). */
  appendMessage(
    conversationId: string,
    message: Omit<MessageRecord, 'id' | 'conversationId'>,
  ): Promise<MessageRecord>;
}
