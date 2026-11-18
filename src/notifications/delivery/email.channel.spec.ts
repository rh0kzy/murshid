jest.mock('nodemailer', () => ({
  __esModule: true,
  default: { createTransport: jest.fn(() => ({ sendMail: jest.fn().mockResolvedValue({ messageId: 'm1' }) })) },
}));

import nodemailer from 'nodemailer';
import { EmailDeliveryChannel } from './email.channel';

describe('EmailDeliveryChannel', () => {
  beforeEach(() => {
    process.env['SMTP_HOST'] = 'smtp.example.test';
    process.env['SMTP_PORT'] = '587';
    jest.clearAllMocks();
  });

  it('sets explicit timeouts on every SMTP call', async () => {
    await new EmailDeliveryChannel({} as never).send({
      tenantId: 't1',
      channel: 'email',
      to: 'agent@example.test',
      subject: 's',
      text: 't',
    });
    const options = (nodemailer.createTransport as jest.Mock).mock.calls[0]![0];
    expect(options.connectionTimeout).toBe(10_000);
    expect(options.greetingTimeout).toBe(10_000);
    expect(options.socketTimeout).toBe(15_000);
  });
});
