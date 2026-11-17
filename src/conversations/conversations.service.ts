import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Conversation, Message } from '@prisma/client';
import type { ChannelName } from '../channels/channel-connector.interface';
import { PrismaService } from '../common/prisma.service';
import type {
  ConversationsService as ConversationsServiceInterface,
  PersistedMessage,
} from './conversations.service.interface';
import type {
  ConversationRecord,
  MessageRecord,
  OutboundMessageInput,
} from './conversations.types';
import { isWithinCustomerServiceWindow } from './conversations.service.interface';

/**
 * Prisma-backed persistence. Dedupe relies on the unique index on
 * messages.provider_message_id: a Meta retry (same wamid) hits P2002 and we
 * return the existing row instead of duplicating or throwing.
 */
@Injectable()
export class ConversationsService implements ConversationsServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async findOrCreateByContact(
    tenantId: string,
    channel: ChannelName,
    channelContactRef: string,
  ): Promise<{ conversation: ConversationRecord; createdConversation: boolean }> {
    const existing = await this.prisma.conversation.findUnique({
      where: { tenantId_channel_channelContactRef: { tenantId, channel, channelContactRef } },
    });
    if (existing) {
      return { conversation: this.toConversation(existing), createdConversation: false };
    }
    try {
      const created = await this.prisma.conversation.create({
        data: { tenantId, channel, channelContactRef },
      });
      return { conversation: this.toConversation(created), createdConversation: true };
    } catch (error) {
      // Lost a race (concurrent first contact) — the winner's row is the truth.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const row = await this.prisma.conversation.findUnique({
          where: { tenantId_channel_channelContactRef: { tenantId, channel, channelContactRef } },
        });
        if (row) return { conversation: this.toConversation(row), createdConversation: false };
      }
      throw error;
    }
  }

  async appendMessage(
    tenantId: string,
    conversationId: string,
    message: Omit<MessageRecord, 'id' | 'conversationId' | 'tenantId'>,
  ): Promise<PersistedMessage> {
    // Guard: the conversation must belong to this tenant (no cross-tenant writes).
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      select: { id: true },
    });
    if (!conversation) {
      throw new Error(`Conversation ${conversationId} not found for tenant ${tenantId}`);
    }

    let row: Message;
    try {
      row = await this.prisma.message.create({
        data: {
          tenantId,
          conversationId,
          direction: message.direction,
          channel: message.channel,
          type: message.type,
          providerMessageId: message.providerMessageId,
          language: message.language,
          sentiment: message.sentiment,
          body: message.body,
          mediaId: message.mediaId,
          mediaMimeType: message.mediaMimeType,
          rawPayloadRef: message.rawPayloadRef,
          deliveryStatus: message.deliveryStatus,
          failureReason: message.failureReason,
        },
      });
    } catch (error) {
      // Unique violation on provider_message_id = Meta webhook retry.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.message.findUnique({
          where: { providerMessageId: message.providerMessageId },
        });
        if (existing) {
          return { message: this.toMessage(existing), wasCreated: false, createdConversation: false };
        }
      }
      throw error;
    }

    // Every inbound message (re)arms the 24-hour customer service window.
    if (message.direction === 'inbound') {
      await this.prisma.conversation.update({
        where: { id: conversationId },
        data: { lastInboundAt: row.createdAt },
      });
    }
    return { message: this.toMessage(row), wasCreated: true, createdConversation: false };
  }

  async resolveTenantByOutboundProviderId(
    providerMessageId: string,
  ): Promise<{ tenantId: string } | null> {
    const row = await this.prisma.message.findUnique({
      where: { providerMessageId },
      select: { tenantId: true },
    });
    return row ? { tenantId: row.tenantId } : null;
  }

  async updateOutboundStatus(
    tenantId: string,
    providerMessageId: string,
    status: 'sent' | 'delivered' | 'read' | 'failed',
    failureReason?: string,
  ): Promise<boolean> {
    const result = await this.prisma.message.updateMany({
      where: { tenantId, providerMessageId },
      data: { deliveryStatus: status, failureReason },
    });
    return result.count > 0;
  }

  async appendOutboundMessage(
    tenantId: string,
    conversationId: string,
    input: OutboundMessageInput,
  ): Promise<MessageRecord> {
    const message = await this.appendMessage(tenantId, conversationId, {
      direction: 'outbound',
      channel: input.channel,
      type: input.type ?? 'text',
      providerMessageId: input.providerMessageId,
      body: input.body,
      deliveryStatus: input.deliveryStatus,
      failureReason: input.failureReason,
    });
    return message.message;
  }

  async getFreeFormWindow(conversationId: string): Promise<{
    allowed: boolean;
    lastInboundAt: Date | null;
  }> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { lastInboundAt: true },
    });
    const lastInboundAt = conversation?.lastInboundAt ?? null;
    return {
      allowed: isWithinCustomerServiceWindow(lastInboundAt),
      lastInboundAt,
    };
  }

  private toConversation(row: Conversation): ConversationRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      channel: row.channel as ChannelName,
      channelContactRef: row.channelContactRef,
      language: row.language ?? undefined,
      status: row.status as ConversationRecord['status'],
      lastInboundAt: row.lastInboundAt ?? undefined,
    };
  }

  private toMessage(row: Message): MessageRecord {
    return {
      id: row.id,
      conversationId: row.conversationId,
      tenantId: row.tenantId,
      direction: row.direction as MessageRecord['direction'],
      channel: row.channel as ChannelName,
      type: row.type as MessageRecord['type'],
      providerMessageId: row.providerMessageId ?? undefined,
      language: row.language ?? undefined,
      sentiment: row.sentiment ?? undefined,
      body: row.body ?? undefined,
      mediaId: row.mediaId ?? undefined,
      mediaMimeType: row.mediaMimeType ?? undefined,
      rawPayloadRef: row.rawPayloadRef ?? undefined,
      deliveryStatus: (row.deliveryStatus ?? undefined) as MessageRecord['deliveryStatus'],
      failureReason: row.failureReason ?? undefined,
    };
  }
}
