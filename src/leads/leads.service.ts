import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../common/not-implemented.error';
import { PrismaService } from '../common/prisma.service';
import type { LeadsService as LeadsServiceInterface } from './leads.service.interface';
import type { LeadRecord, LeadUpsertInput } from './leads.types';

@Injectable()
export class LeadsService implements LeadsServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(_tenantId: string, _input: LeadUpsertInput): Promise<LeadRecord> {
    // TODO(leads): upsert on (tenant_id, channel_contact_ref); merge LLM
    // extracted fields; evaluate cold/warm/hot (see interface TODO).
    void this.prisma;
    throw new NotImplementedError('LeadsService.upsert');
  }

  async setStatus(
    _tenantId: string,
    _leadId: string,
    _status: LeadRecord['status'],
  ): Promise<void> {
    // TODO(leads): guarded update WHERE tenant_id = $1 (no cross-tenant writes).
    throw new NotImplementedError('LeadsService.setStatus');
  }
}
