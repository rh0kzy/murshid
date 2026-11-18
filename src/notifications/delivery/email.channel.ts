import { Inject, Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { ENV } from '../../config/env.token';
import type { Env } from '../../config/env.schema';
import { logger } from '../../common/logger';
import type { AgentDeliveryInput, AgentDeliveryResult } from './delivery.types';

@Injectable()
export class EmailDeliveryChannel {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async send(input: AgentDeliveryInput): Promise<AgentDeliveryResult> {
    if (!input.to) return { ok: false, skipped: true, skipReason: 'no_agent_email' };
    const host = process.env['SMTP_HOST'];
    const port = Number(process.env['SMTP_PORT'] || 587);
    const user = process.env['SMTP_USER'];
    const pass = process.env['SMTP_PASS'];
    const from = process.env['SMTP_FROM'] || user || 'murshid@localhost';
    if (!host) {
      logger.warn({ msg: 'email alert skipped: SMTP_HOST not configured', tenantId: input.tenantId });
      return { ok: false, skipped: true, skipReason: 'smtp_not_configured' };
    }
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: String(process.env['SMTP_SECURE'] || '').toLowerCase() === 'true' || port === 465,
        auth: user ? { user, pass } : undefined,
        // M7: never let a hung SMTP server stall a notification worker.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      const info = await transporter.sendMail({
        from,
        to: input.to,
        subject: input.subject,
        text: input.text,
      });
      return { ok: true, providerMessageId: info.messageId };
    } catch (error) {
      const msg = String((error as Error).message).slice(0, 300);
      logger.error({ msg: 'email alert failed', reason: msg });
      return { ok: false, error: msg };
    }
  }
}
