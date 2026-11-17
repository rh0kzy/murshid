import { PrivacyService } from './privacy.service';

describe('PrivacyService.deleteCustomerData', () => {
  it('deletes all tenant-scoped data for a given phone', async () => {
    const prisma = {
      conversation: { findMany: jest.fn().mockResolvedValue([{ id: 'c1' }]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      lead: { findMany: jest.fn().mockResolvedValue([{ id: 'l1' }]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      notification: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      handoff: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      message: { deleteMany: jest.fn().mockResolvedValue({ count: 5 }) },
      leadNote: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const svc = new PrivacyService(prisma as never);
    const res = await svc.deleteCustomerData('t1', '+971 50 000 0001');
    expect(res.deleted).toBe(true);
    expect(prisma.message.deleteMany).toHaveBeenCalled();
    expect(prisma.conversation.deleteMany).toHaveBeenCalledWith({ where: { tenantId: 't1', id: { in: ['c1'] } } });
    expect(prisma.lead.deleteMany).toHaveBeenCalledWith({ where: { tenantId: 't1', id: { in: ['l1'] } } });
  });
});
