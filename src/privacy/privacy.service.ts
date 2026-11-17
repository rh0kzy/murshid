import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { logger } from '../common/logger';
import { maskPhoneNumber } from '../common/pii';

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, '').trim() || value.trim();
}

@Injectable()
export class PrivacyService {
  constructor(private readonly prisma: PrismaService) {}

  async deleteCustomerData(tenantId: string, phoneRaw: string): Promise<{ deleted: boolean; counts: Record<string, number> }> {
    const phone = normalizePhone(phoneRaw);
    logger.info({ msg: 'customer data deletion requested', tenantId, phone: maskPhoneNumber(phone) });
    const conversations = await this.prisma.conversation.findMany({
      where: { tenantId, channelContactRef: phone },
      select: { id: true },
    });
    const convIds = conversations.map((c) => c.id);
    const leads = await this.prisma.lead.findMany({ where: { tenantId, phone }, select: { id: true } });
    const leadIds = leads.map((l) => l.id);

    const counts: Record<string, number> = {};
    const del = async (name: string, fn: () => Promise<{ count: number }>) => {
      try { counts[name] = (await fn()).count; } catch { counts[name] = 0; }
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

    return { deleted: true, counts };
  }

  async cleanupRetention(): Promise<void> {
    const tenants = await this.prisma.tenant.findMany({ select: { id: true, retentionConfig: true } });
    for (const t of tenants) {
      const rc = (t.retentionConfig ?? {}) as Record<string, unknown>;
      const msgDays = typeof rc['messageDays'] === 'number' ? (rc['messageDays'] as number) : undefined;
      const leadDays = typeof rc['leadDays'] === 'number' ? (rc['leadDays'] as number) : undefined;
      try {
        if (msgDays && msgDays > 0) {
          const before = new Date(Date.now() - msgDays * 24 * 60 * 60 * 1000);
          const res = await this.prisma.message.updateMany({
            where: { tenantId: t.id, createdAt: { lt: before }, body: { not: null } },
            data: { body: null },
          });
          if (res.count) logger.info({ msg: 'retention: redacted message bodies', tenantId: t.id, count: res.count });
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
