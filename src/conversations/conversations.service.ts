import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../common/not-implemented.error';
import { PrismaService } from '../common/prisma.service';
import type { ConversationsService as ConversationsServiceInterface } from './conversations.service.interface';
import type { ConversationRecord, MessageRecord } from './conversations.types';

@Injectable()
export class ConversationsService implements ConversationsServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async findOrCreateByContact(
    _tenantId: string,
    _channel: string,
    _channelContactRef: string,
  ): Promise<ConversationRecord> {
    // TODO(conversations): upsert on (tenant_id, channel, channel_contact_ref)
    // with an ON CONFLICT insert; keep status 'open'.
    void this.prisma;
    throw new NotImplementedError('ConversationsService.findOrCreateByContact');
  }

  async appendMessage(
    _conversationId: string,
    _message: Omit<MessageRecord, 'id' | 'conversationId'>,
  ): Promise<MessageRecord> {
    // TODO(conversations): insert with tenant scoping verified; rely on the
    // unique index on provider_message_id for idempotent dedupe.
    throw new NotImplementedError('ConversationsService.appendMessage');
  }
}
