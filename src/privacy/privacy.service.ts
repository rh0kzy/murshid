import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { logger } from '../common/logger';
import { maskPhoneNumber } from '../common/pii';

/**
 * Phone numbers arrive in several shapes: Meta sends digits only, operators
 * paste `+971 50 123 4567`, and stored leads may keep the `+`. Every lookup
 * therefore uses all canonical variants, and only digits are used for masking.
 */
function phoneVariants(value: string): string[] {
  const raw = value.trim();
  const digits = raw.replace(/\D/g, '');
  return Array.from(new Set([digits, raw, digits ? `+${digits}` : ''])).filter(Boolean);
}

@Injectable()
export class PrivacyService {
  constructor(private readonly prisma: PrismaService) {}

  async deleteCustomerData(
    tenantId: string,
    phoneRaw: string,
  ): Promise<{ deleted: boolean; counts: Record<string, number> }> {
    const variants = phoneVariants(phoneRaw);
    logger.info({ msg: 'customer data deletion requested', tenantId, phone: maskPhoneNumber(variants[0]) });

    const conversations = await this.prisma.conversation.findMany({
      where: { tenantId, channelContactRef: { in: variants } },
      select: { id: true },
    });
    const convIds = conversations.map((c) => c.id);
    const leads = await this.prisma.lead.findMany({
      where: { tenantId, phone: { in: variants } },
      select: { id: true },
    });
    const leadIds = leads.map((l) => l.id);

    const counts: Record<string, number> = {};
    const del = async (name: string, fn: () => Promise<{ count: number }>) => {
      try {
        counts[name] = (await fn()).count;
      } catch {
        counts[name] = 0;
      }
    };

    if (convIds.length) {
      await del('notifications', () => this.prisma.notification.deleteMany({ where: { tenantId, conversationId: { in: convIds } } }));
      await del('handoffs', () => this.prisma.handoff.deleteMany({ where: { tenantId, conversationId: { in: convIds } } }));
      await del('messages', () => this.prisma.message.deleteMany({ where: { tenantId, conversationId: { in: convIds } } }));
    }
    if (leadIds.length) {
      await del('leadNotes', () => this.prisma.leadNote.deleteMany({ where: { tenantId, leadId: { in: leadIds } } }));
      await del('notificationsByLead', () => this.prisma.notification.deleteMany({ where: { tenantId, leadId: { in: leadIds } } }));
      await del('handoffsByLead', () => this.prisma.handoff.deleteMany({ where: { tenantId, leadId: { in: leadIds } } }));
      await del('leads', () => this.prisma.lead.deleteMany({ where: { tenantId, id: { in: leadIds } } }));
    }
    if (convIds.length) {
      await del('conversations', () => this.prisma.conversation.deleteMany({ where: { tenantId, id: { in: convIds } } }));
    }

    const deleted = convIds.length > 0 || leadIds.length > 0;
    if (!deleted) {
      logger.warn({ msg: 'customer data deletion matched no rows', tenantId });
    }
    return { deleted, counts };
  }

  async cleanupRetention(): Promise<void> {
    const tenants = await this.prisma.tenant.findMany({ select: { id: true, retentionConfig: true } });
    for (const t of tenants) {
      const rc = (t.retentionConfig ?? {}) as Record<string, unknown>;
      const msgDays = typeof rc['messageDays'] === 'number' ? (rc['messageDays'] as number) : undefined;
      const leadDays = typeof rc['leadDays'] === 'number' ? (rc['leadDays'] as number) : undefined;
      try {
        const staleBefore =
          msgDays && msgDays > 0 ? new Date(Date.now() - msgDays * 24 * 60 * 60 * 1000) : null;

        let staleConvIds: string[] = [];
        let staleLeadIds: string[] = [];
        if (staleBefore) {
          const staleConversations = await this.prisma.conversation.findMany({
            where: { tenantId: t.id, updatedAt: { lt: staleBefore } },
            select: { id: true },
          });
          staleConvIds = staleConversations.map((c) => c.id);
          const staleLeads = await this.prisma.lead.findMany({
            where: { tenantId: t.id, conversationId: { in: staleConvIds } },
            select: { id: true },
          });
          staleLeadIds = staleLeads.map((l) => l.id);
        }

        if (staleBefore) {
          const res = await this.prisma.message.updateMany({
            where: { tenantId: t.id, createdAt: { lt: staleBefore }, body: { not: null } },
            data: { body: null },
          });
          if (res.count) logger.info({ msg: 'retention: redacted message bodies', tenantId: t.id, count: res.count });
        }

        // Customer text survives in derived records; message-body redaction alone
        // is not retention. Clear every derived field tied to a stale conversation.
        if (staleConvIds.length) {
          await this.prisma.conversation.updateMany({
            where: { tenantId: t.id, id: { in: staleConvIds } },
            data: { summary: null, entities: Prisma.JsonNull },
          });
          await this.prisma.handoff.updateMany({
            where: { tenantId: t.id, conversationId: { in: staleConvIds } },
            data: { context: Prisma.JsonNull },
          });
          await this.prisma.notification.updateMany({
            where: { tenantId: t.id, conversationId: { in: staleConvIds } },
            data: { payload: Prisma.JsonNull },
          });
        }
        if (staleLeadIds.length) {
          await this.prisma.leadNote.updateMany({
            where: { tenantId: t.id, leadId: { in: staleLeadIds } },
            data: { body: '' },
          });
          await this.prisma.lead.updateMany({
            where: { tenantId: t.id, id: { in: staleLeadIds } },
            data: { name: null },
          });
          await this.prisma.notification.updateMany({
            where: { tenantId: t.id, leadId: { in: staleLeadIds } },
            data: { payload: Prisma.JsonNull },
          });
        }

        if (leadDays && leadDays > 0) {
          const before = new Date(Date.now() - leadDays * 24 * 60 * 60 * 1000);
          const res = await this.prisma.lead.deleteMany({ where: { tenantId: t.id, createdAt: { lt: before } } });
          if (res.count) logger.info({ msg: 'retention: deleted old leads', tenantId: t.id, count: res.count });
        }
      } catch (error) {
        logger.warn({ msg: 'retention cleanup failed for tenant', tenantId: t.id, reason: String((error as Error).message).slice(0, 160) });
      }
    }
  }
}
