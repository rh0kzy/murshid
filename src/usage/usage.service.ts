import { Injectable } from '@nestjs/common';
import { logger } from '../common/logger';
import { PrismaService } from '../common/prisma.service';
import type { UsageRecordInput } from './usage.service.interface';
import type { UsageService as UsageServiceInterface } from './usage.service.interface';

/**
 * Per-tenant metering. Records are fire-and-forget from the caller's
 * perspective: accounting must never break the message flow, so failures
 * are logged and swallowed here.
 */
@Injectable()
export class UsageService implements UsageServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async record(tenantId: string, input: UsageRecordInput): Promise<void> {
    try {
      await this.prisma.usageLog.create({
        data: {
          tenantId,
          kind: input.kind,
          tokensIn: input.tokensIn ?? 0,
          tokensOut: input.tokensOut ?? 0,
          model: input.model,
          costEstimate: input.costEstimate ?? 0,
          conversationId: input.conversationId,
          step: input.step,
          latencyMs: input.latencyMs,
        },
      });
    } catch (error) {
      logger.error({ msg: 'usage recording failed (non-fatal)', reason: String((error as Error).message) });
    }
  }

  async monthlyTotal(tenantId: string): Promise<{
    tokensIn: number;
    tokensOut: number;
    costEstimate: number;
  }> {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const rows = await this.prisma.usageLog.aggregate({
      where: { tenantId, createdAt: { gte: startOfMonth } },
      _sum: { tokensIn: true, tokensOut: true, costEstimate: true },
    });
    return {
      tokensIn: rows._sum.tokensIn ?? 0,
      tokensOut: rows._sum.tokensOut ?? 0,
      costEstimate: rows._sum.costEstimate?.toNumber() ?? 0,
    };
  }
}
