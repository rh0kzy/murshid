import { Injectable } from '@nestjs/common';
import type { Handoff } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import type { HandoffService as HandoffServiceInterface } from './handoff.service.interface';
import type { HandoffReasonValue, HandoffRecord, RaiseHandoffInput } from './handoff.types';

/**
 * Persists human escalations and flips the conversation to handed_off.
 * Alert delivery (agent WhatsApp/push/email) is deliberately out of scope:
 * the record is durable and ready for the notification worker.
 *
 * One open handoff per conversation: a retried pipeline reuses the existing
 * record instead of spamming the agent queue.
 */
@Injectable()
export class HandoffService implements HandoffServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async raise(tenantId: string, input: RaiseHandoffInput): Promise<HandoffRecord> {
    const existing = await this.prisma.handoff.findFirst({
      where: { tenantId, conversationId: input.conversationId, status: 'open' },
      orderBy: { createdAt: 'desc' },
    });
    const row =
      existing ??
      (await this.prisma.handoff.create({
        data: {
          tenantId,
          conversationId: input.conversationId,
          leadId: input.leadId,
          reason: input.reason as HandoffReasonValue,
          status: 'open',
          context: (input.context ?? {}) as unknown as object,
        },
      }));

    if (existing && input.context) {
      await this.prisma.handoff.update({
        where: { id: existing.id },
        data: { context: { ...(existing.context as object), ...input.context } as object },
      });
    }

    await this.prisma.conversation.updateMany({
      where: { id: input.conversationId, tenantId },
      data: { status: 'handed_off' },
    });
    return toRecord(row);
  }
}

function toRecord(row: Handoff): HandoffRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    conversationId: row.conversationId,
    leadId: row.leadId ?? undefined,
    reason: row.reason as HandoffReasonValue,
    status: row.status as HandoffRecord['status'],
    context:
      row.context && typeof row.context === 'object'
        ? (row.context as Record<string, unknown>)
        : undefined,
    notifiedAt: row.notifiedAt?.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString(),
  };
}
