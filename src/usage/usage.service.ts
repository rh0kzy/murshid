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

  /** M6: today's LLM call count and estimated spend, tenant-scoped. */
  async getDailyLlmUsage(tenantId: string): Promise<{ calls: number; costUsd: number }> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const row = await this.prisma.usageLog.aggregate({
      where: {
        tenantId,
        kind: { in: ['llm_completion', 'llm_embedding'] },
        createdAt: { gte: startOfDay },
      },
      _count: { _all: true },
      _sum: { costEstimate: true },
    });
    return {
      calls: row._count._all,
      costUsd: Number(row._sum.costEstimate?.toNumber?.() ?? row._sum.costEstimate ?? 0),
    };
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

  async getDashboardStats(
    tenantId: string,
    opts: { from?: Date; to?: Date; days?: number } = {},
  ) {
    const to = opts.to && !Number.isNaN(opts.to.getTime()) ? opts.to : new Date();
    const from =
      opts.from && !Number.isNaN(opts.from.getTime())
        ? opts.from
        : new Date(to.getTime() - (opts.days && opts.days > 0 ? opts.days : 30) * 24 * 60 * 60 * 1000);

    const [totals, byStep, byModel, latency, daily] = await Promise.all([
      this.prisma.usageLog.aggregate({
        where: { tenantId, createdAt: { gte: from, lte: to } },
        _sum: { tokensIn: true, tokensOut: true, costEstimate: true },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<Array<{ step: string | null; tokens_in: bigint | number | null; tokens_out: bigint | number | null; cost: number | string | null; count: bigint | number }>>`
        SELECT "step" as step,
               COALESCE(SUM("tokens_in"), 0)::bigint as tokens_in,
               COALESCE(SUM("tokens_out"), 0)::bigint as tokens_out,
               COALESCE(SUM("cost_estimate"), 0)::float as cost,
               COUNT(*)::bigint as count
        FROM "usage_logs"
        WHERE "tenant_id" = ${tenantId} AND "created_at" >= ${from} AND "created_at" <= ${to}
        GROUP BY "step"
        ORDER BY cost DESC NULLS LAST`,
      this.prisma.$queryRaw<Array<{ model: string | null; tokens_in: bigint | number | null; tokens_out: bigint | number | null; cost: number | string | null; count: bigint | number }>>`
        SELECT "model" as model,
               COALESCE(SUM("tokens_in"), 0)::bigint as tokens_in,
               COALESCE(SUM("tokens_out"), 0)::bigint as tokens_out,
               COALESCE(SUM("cost_estimate"), 0)::float as cost,
               COUNT(*)::bigint as count
        FROM "usage_logs"
        WHERE "tenant_id" = ${tenantId} AND "created_at" >= ${from} AND "created_at" <= ${to}
        GROUP BY "model"
        ORDER BY cost DESC NULLS LAST`,
      this.prisma.$queryRaw<Array<{ step: string | null; model: string | null; p50: number | null; p95: number | null; count: bigint | number }>>`
        SELECT "step" as step,
               "model" as model,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY "latency_ms")::float AS p50,
               percentile_cont(0.95) WITHIN GROUP (ORDER BY "latency_ms")::float AS p95,
               COUNT(*)::bigint as count
        FROM "usage_logs"
        WHERE "tenant_id" = ${tenantId}
          AND "created_at" >= ${from} AND "created_at" <= ${to}
          AND "latency_ms" IS NOT NULL
        GROUP BY "step", "model"
        ORDER BY count DESC`,
      this.prisma.$queryRaw<Array<{ day: Date; tokens_in: bigint | number | null; tokens_out: bigint | number | null; cost: number | string | null; count: bigint | number }>>`
        SELECT date_trunc('day', "created_at") AS day,
               COALESCE(SUM("tokens_in"), 0)::bigint as tokens_in,
               COALESCE(SUM("tokens_out"), 0)::bigint as tokens_out,
               COALESCE(SUM("cost_estimate"), 0)::float as cost,
               COUNT(*)::bigint as count
        FROM "usage_logs"
        WHERE "tenant_id" = ${tenantId} AND "created_at" >= ${from} AND "created_at" <= ${to}
        GROUP BY 1 ORDER BY 1 ASC`,
    ]);

    const num = (v: bigint | number | string | null | undefined): number => {
      if (v === null || v === undefined) return 0;
      if (typeof v === 'bigint') return Number(v);
      if (typeof v === 'string') return Number(v);
      return v;
    };

    return {
      from,
      to,
      totals: {
        tokensIn: totals._sum.tokensIn ?? 0,
        tokensOut: totals._sum.tokensOut ?? 0,
        costEstimate: totals._sum.costEstimate?.toNumber() ?? 0,
        count: totals._count._all,
      },
      byStep: byStep.map((r) => ({
        step: r.step ?? 'unknown',
        tokensIn: num(r.tokens_in),
        tokensOut: num(r.tokens_out),
        costEstimate: num(r.cost),
        count: num(r.count),
      })),
      byModel: byModel.map((r) => ({
        model: r.model ?? 'unknown',
        tokensIn: num(r.tokens_in),
        tokensOut: num(r.tokens_out),
        costEstimate: num(r.cost),
        count: num(r.count),
      })),
      latency: latency.map((r) => ({
        step: r.step ?? 'unknown',
        model: r.model ?? 'unknown',
        p50Ms: r.p50 == null ? null : Math.round(Number(r.p50)),
        p95Ms: r.p95 == null ? null : Math.round(Number(r.p95)),
        count: num(r.count),
      })),
      daily: daily.map((r) => ({
        day: r.day,
        tokensIn: num(r.tokens_in),
        tokensOut: num(r.tokens_out),
        costEstimate: num(r.cost),
        count: num(r.count),
      })),
    };
  }
}
