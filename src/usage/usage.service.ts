import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../common/not-implemented.error';
import { PrismaService } from '../common/prisma.service';
import type { UsageRecordInput } from './usage.service.interface';
import type { UsageService as UsageServiceInterface } from './usage.service.interface';

@Injectable()
export class UsageService implements UsageServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async record(_tenantId: string, _input: UsageRecordInput): Promise<void> {
    // TODO(usage): insert usage_logs (tenant_id, kind, tokens_in, tokens_out,
    // model, cost_estimate). Fire-and-forget semantics; must never break the
    // pipeline — wrap failures in a logged catch at call sites.
    void this.prisma;
    throw new NotImplementedError('UsageService.record');
  }

  async monthlyTotal(_tenantId: string): Promise<{
    tokensIn: number;
    tokensOut: number;
    costEstimate: number;
  }> {
    // TODO(usage): SUM over usage_logs WHERE tenant_id = $1 AND created_at >= date_trunc('month', now()).
    throw new NotImplementedError('UsageService.monthlyTotal');
  }
}
