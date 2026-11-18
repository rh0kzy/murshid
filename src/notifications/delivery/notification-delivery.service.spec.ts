import { NotificationDeliveryService } from './notification-delivery.service';

describe('NotificationDeliveryService fallback', () => {
  function build() {
    const prisma = { tenant: { findUnique: jest.fn().mockResolvedValue({ alertConfig: { channelPreferences: ['whatsapp','email','log'], agent: { whatsappNumber: '+971500000010', email: 'a@b.com' }, whatsappTemplate: null }, escalation: null, timezone: 'Asia/Dubai' }) } } as unknown as { tenant: { findUnique: jest.Mock } };
    const whatsapp = { send: jest.fn() } as unknown as { send: jest.Mock };
    const email = { send: jest.fn() } as unknown as { send: jest.Mock };
    const log = { send: jest.fn().mockResolvedValue({ ok: true }) } as unknown as { send: jest.Mock };
    const svc = new NotificationDeliveryService(prisma as never, whatsapp as never, email as never, log as never);
    return { svc, whatsapp, email, log };
  }

  it('falls back when WhatsApp skipped due to closed window without template', async () => {
    const { svc, whatsapp, email } = build();
    whatsapp.send.mockResolvedValue({ ok: false, skipped: true, skipReason: 'outside_window_no_template' });
    email.send.mockResolvedValue({ ok: true, providerMessageId: 'em-1' });
    const res = await svc.deliver('t1', 'whatsapp', { subject: 's', text: 't', template: null });
    expect(whatsapp.send).toHaveBeenCalled();
    expect(email.send).toHaveBeenCalled();
    expect(res.channelUsed).toBe('email');
    expect(res.result.ok).toBe(true);
  });

  it('continues to other channels when SMTP fails hard', async () => {
    const { svc, email, log, whatsapp } = build();
    whatsapp.send.mockResolvedValue({ ok: false, skipped: true, skipReason: 'outside_window_no_template' });
    email.send.mockResolvedValue({ ok: false, error: 'smtp timeout' });
    log.send.mockResolvedValue({ ok: true });
    const res = await svc.deliver('t1', 'email', { subject: 's', text: 't', template: null });
    expect(email.send).toHaveBeenCalled();
    expect(log.send).toHaveBeenCalled();
    expect(res.result.ok).toBe(true);
    expect(res.channelUsed).toBe('log');
  });

  it('uses log channel as final fallback', async () => {
    const { svc, whatsapp, email, log } = build();
    whatsapp.send.mockResolvedValue({ ok: false, skipped: true, skipReason: 'no_agent_whatsapp_number' });
    email.send.mockResolvedValue({ ok: false, skipped: true, skipReason: 'no_agent_email' });
    log.send.mockResolvedValue({ ok: true });
    const res = await svc.deliver('t1', 'whatsapp', { subject: 's', text: 't', template: null });
    expect(res.channelUsed).toBe('log');
    expect(res.result.ok).toBe(true);
  });
});
