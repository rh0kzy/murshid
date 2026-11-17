import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import type { AgentDeliveryInput, AgentDeliveryResult } from './delivery.types';

@Injectable()
export class LogDeliveryChannel {
  async send(input: AgentDeliveryInput): Promise<AgentDeliveryResult> {
    logger.info({
      msg: 'agent alert (log channel)',
      tenantId: input.tenantId,
      to: input.to ?? 'log',
      subject: input.subject,
      text: input.text,
    });
    return { ok: true };
  }
}
