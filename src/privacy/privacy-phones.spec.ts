import { Prisma } from '@prisma/client';
import { PrivacyService } from './privacy.service';

function prismaMock() {
  return {
    conversation: { findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    lead: { findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    notification: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    handoff: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    message: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    leadNote: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    tenant: { findMany: jest.fn().mockResolvedValue([]) },
  };
}

describe('deleteCustomerData phone normalization', () => {
  it('looks up conversations by both digits-only and formatted phone variants', async () => {
    const prisma = prismaMock();
    await new PrivacyService(prisma as never).deleteCustomerData('t1', '+971 50 000 0001');
    const where = prisma.conversation.findMany.mock.calls[0]![0].where;
    expect(where.tenantId).toBe('t1');
    expect(where.channelContactRef.in).toEqual(
      expect.arrayContaining(['971500000001', '+971500000001', '+971 50 000 0001']),
    );
  });

  it('looks up leads by both digits-only and formatted phone variants', async () => {
    const prisma = prismaMock();
    await new PrivacyService(prisma as never).deleteCustomerData('t1', '+971 50 000 0001');
    const where = prisma.lead.findMany.mock.calls[0]![0].where;
    expect(where.tenantId).toBe('t1');
    expect(where.phone.in).toEqual(expect.arrayContaining(['971500000001', '+971500000001']));
  });

  it('reports deleted=false when no rows matched', async () => {
    const prisma = prismaMock();
    const result = await new PrivacyService(prisma as never).deleteCustomerData('t1', '+971 50 000 0001');
    expect(result.deleted).toBe(false);
  });
});

describe('cleanupRetention derived-data redaction', () => {
  function retentionPrisma() {
    const prisma = prismaMock();
    prisma.tenant.findMany.mockResolvedValue([
      { id: 't1', retentionConfig: { messageDays: 30, leadDays: 365 } },
    ]);
    prisma.conversation.findMany.mockResolvedValue([{ id: 'c1' }]);
    prisma.lead.findMany.mockResolvedValue([{ id: 'l1' }]);
    return prisma;
  }

  it('redacts summary and entities on stale conversations', async () => {
    const prisma = retentionPrisma();
    await new PrivacyService(prisma as never).cleanupRetention();
    expect(prisma.conversation.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', id: { in: ['c1'] } },
      data: { summary: null, entities: Prisma.JsonNull },
    });
  });

  it('redacts lead notes, handoff context and notification payloads for stale contacts', async () => {
    const prisma = retentionPrisma();
    await new PrivacyService(prisma as never).cleanupRetention();
    expect(prisma.leadNote.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', leadId: { in: ['l1'] } } }),
    );
    expect(prisma.handoff.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', conversationId: { in: ['c1'] } } }),
    );
    expect(prisma.notification.updateMany).toHaveBeenCalled();
  });

  it('scopes every retention write to the tenant', async () => {
    const prisma = retentionPrisma();
    await new PrivacyService(prisma as never).cleanupRetention();
    for (const call of prisma.conversation.updateMany.mock.calls) {
      expect(call[0].where.tenantId).toBe('t1');
    }
    for (const call of prisma.message.updateMany.mock.calls) {
      expect(call[0].where.tenantId).toBe('t1');
    }
    for (const call of prisma.lead.deleteMany.mock.calls) {
      expect(call[0].where.tenantId).toBe('t1');
    }
  });
});
