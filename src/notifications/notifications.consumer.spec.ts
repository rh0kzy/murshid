import { NotificationsConsumer } from './notifications.consumer';

describe('NotificationsConsumer status transitions', () => {
  function build(row: unknown, deliveryResult: unknown, alertConfig: unknown = null) {
    const prisma = {
      notification: {
        findUnique: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockResolvedValue({}),
      },
      tenant: { findUnique: jest.fn().mockResolvedValue({ id: 't1', alertConfig, escalation: null, timezone: 'UTC' }) },
    } as unknown as { notification: { findUnique: jest.Mock; update: jest.Mock }; tenant: { findUnique: jest.Mock } };
    const delivery = { deliver: jest.fn().mockResolvedValue({ result: deliveryResult, channelUsed: 'log' }) } as unknown as { deliver: jest.Mock };
    // M7: the consumer reschedules deferred jobs through the notification service.
    const notifications = { reschedule: jest.fn().mockResolvedValue(undefined) };
    // M7: dead-lettering only happens on the last attempt; stub it in unit tests.
    const deadLetter = { record: jest.fn().mockResolvedValue(undefined) };
    const svc = new NotificationsConsumer({} as never, { REDIS_URL: 'redis://x', NODE_ENV: 'test' } as never, prisma as never, delivery as never, notifications as never, deadLetter as never);
    return { svc, prisma, delivery, notifications };
  }

  const baseRow = { id: 'n1', tenantId: 't1', channel: 'log', trigger: 'lead_hot', status: 'queued', attempts: 0, payload: { rendered: { subject: 's', text: 't', templateParams: [] } } };

  it('marks sent on success', async () => {
    const { svc, prisma } = build(baseRow, { ok: true, providerMessageId: 'p1' });
    await svc.process({ notificationId: 'n1', tenantId: 't1' });
    expect(prisma.notification.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'sent', attempts: 1 }) }));
  });

  it('marks skipped on skip', async () => {
    const { svc, prisma } = build(baseRow, { ok: false, skipped: true, skipReason: 'outside_window_no_template' });
    await svc.process({ notificationId: 'n1', tenantId: 't1' });
    expect(prisma.notification.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'skipped', skipReason: 'outside_window_no_template' }) }));
  });

  it('reschedules a quiet-hours-deferred notification instead of burning retries', async () => {
    const row = {
      ...baseRow,
      payload: { deferQuietHours: true, urgent: false, rendered: { subject: 's', text: 't', templateParams: [] } },
    };
    const alertConfig = {
      quietHours: { timezone: 'UTC', days: [0, 1, 2, 3, 4, 5, 6], start: '00:00', end: '23:59', enabled: true },
      bypassQuietHoursForUrgent: true,
      channelPreferences: ['log'],
      agent: {},
    };
    const { svc, notifications, delivery, prisma } = build(row, { ok: true }, alertConfig);
    await expect(svc.process({ notificationId: 'n1', tenantId: 't1' })).resolves.toBeUndefined();
    expect(notifications.reschedule).toHaveBeenCalledWith('n1', expect.any(Number));
    expect(delivery.deliver).not.toHaveBeenCalled();
    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('increments attempts and throws on failure for retry', async () => {
    const { svc, prisma } = build(baseRow, { ok: false, error: 'boom' });
    await expect(svc.process({ notificationId: 'n1', tenantId: 't1' })).rejects.toThrow('boom');
    expect(prisma.notification.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ attempts: 1, lastError: 'boom' }) }));
  });
});
