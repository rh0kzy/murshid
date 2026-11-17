import { NotificationService } from './notification.service';

describe('NotificationService dedupe', () => {
  it('builds stable dedupe keys', () => {
    const svc = new NotificationService({ notification: { findFirst: jest.fn(), create: jest.fn() }, tenant: { findUnique: jest.fn() } } as never, {} as never, { NODE_ENV: 'test' } as never);
    expect(svc.buildDedupeKey('t', 'l', 'lead_hot')).toBe('t:l:lead_hot:lead_hot');
    expect(svc.buildDedupeKey('t', 'l', 'handoff', 'complaint')).toBe('t:l:handoff:complaint');
  });

  it('dedupes within cooldown when recent queued/sent/skipped exists', async () => {
    const prisma = { notification: { findFirst: jest.fn().mockResolvedValue({ id: 'n1' }), create: jest.fn() }, tenant: { findUnique: jest.fn() } } as unknown as { notification: { findFirst: jest.Mock } };
    const svc = new NotificationService(prisma as never, {} as never, { NODE_ENV: 'test' } as never);
    await expect(svc.shouldDedupe('t', 'k', 60)).resolves.toBe(true);
    expect(prisma.notification.findFirst).toHaveBeenCalled();
  });

  it('does not dedupe when no recent notification', async () => {
    const prisma = { notification: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() }, tenant: { findUnique: jest.fn() } } as unknown as { notification: { findFirst: jest.Mock } };
    const svc = new NotificationService(prisma as never, {} as never, { NODE_ENV: 'test' } as never);
    await expect(svc.shouldDedupe('t', 'k', 60)).resolves.toBe(false);
  });
});
