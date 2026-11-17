import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../common/not-implemented.error';
import { PrismaService } from '../common/prisma.service';
import type { HandoffService as HandoffServiceInterface } from './handoff.service.interface';
import type { HandoffRecord, RaiseHandoffInput } from './handoff.types';

@Injectable()
export class HandoffService implements HandoffServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async raise(_tenantId: string, _input: RaiseHandoffInput): Promise<HandoffRecord> {
    // TODO(handoff): insert handoffs row with status 'open', then notify the
    // agency agent — WhatsApp template message / push / email. Notification
    // transport is a tenant_channels concern (which channel to alert on).
    void this.prisma;
    throw new NotImplementedError('HandoffService.raise');
  }
}
