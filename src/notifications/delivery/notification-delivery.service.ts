import { Injectable } from '@nestjs/common';
import type { AlertChannel } from '../../alerts/alert.types';
import { resolveAlertConfig } from '../../alerts/alert.config';
import { PrismaService } from '../../common/prisma.service';
import { logger } from '../../common/logger';
import type { AgentDeliveryInput, AgentDeliveryResult } from './delivery.types';
import { EmailDeliveryChannel } from './email.channel';
import { LogDeliveryChannel } from './log.channel';
import { WhatsAppAgentDeliveryChannel } from './whatsapp-agent.channel';

@Injectable()
export class NotificationDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsAppAgentDeliveryChannel,
    private readonly email: EmailDeliveryChannel,
    private readonly logChannel: LogDeliveryChannel,
  ) {}

  async deliver(
    tenantId: string,
    preferredChannel: AlertChannel,
    input: Omit<AgentDeliveryInput, 'tenantId' | 'channel'>,
  ): Promise<{ result: AgentDeliveryResult; channelUsed?: AlertChannel }> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    const cfg = resolveAlertConfig(tenant?.alertConfig ?? tenant?.escalation, tenant?.timezone);
    const order = buildFallbackOrder(preferredChannel, cfg.channelPreferences);
    let last: AgentDeliveryResult = { ok: false, skipped: true, skipReason: 'no_channels' };

    for (const channel of order) {
      const to =
        channel === 'email' ? cfg.agent.email : channel === 'whatsapp' ? cfg.agent.whatsappNumber : undefined;
      const res = await this.sendChannel(channel, { ...input, tenantId, channel, to, agentWhatsappNumber: cfg.agent.whatsappNumber });
      last = res;
      if (res.ok) return { result: res, channelUsed: channel };
      if (res.skipped) {
        logger.info({ msg: 'notification channel skipped, trying fallback', channel, reason: res.skipReason });
        continue;
      }
      // hard failure: continue to fallback as well? spec says "fall back to the next channel..." - applies to skips; failures should be retried by queue but also fallback useful.
      logger.warn({ msg: 'notification channel failed, trying fallback', channel, error: res.error });
    }
    return { result: last };
  }

  private async sendChannel(channel: AlertChannel, input: AgentDeliveryInput): Promise<AgentDeliveryResult> {
    if (channel === 'whatsapp') return this.whatsapp.send(input);
    if (channel === 'email') return this.email.send(input);
    return this.logChannel.send(input);
  }
}

function buildFallbackOrder(preferred: AlertChannel, prefs: AlertChannel[]): AlertChannel[] {
  const seen = new Set<AlertChannel>();
  const out: AlertChannel[] = [];
  const add = (c: AlertChannel) => {
    if (!seen.has(c)) { seen.add(c); out.push(c); }
  };
  add(preferred);
  for (const c of prefs) add(c);
  add('log');
  return out;
}
