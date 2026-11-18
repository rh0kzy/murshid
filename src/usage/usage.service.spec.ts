/* eslint-disable @typescript-eslint/no-explicit-any */
import { UsageService } from './usage.service';

describe('UsageService.getDashboardStats', () => {
  const prisma = {
    usageLog: {
      aggregate: jest.fn(),
      create: jest.fn(),
    },
    $queryRaw: jest.fn(),
  } as any;
  const svc = new UsageService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('reads today\'s LLM calls and cost scoped to the tenant', async () => {
    prisma.usageLog.aggregate.mockResolvedValue({
      _count: { _all: 12 },
      _sum: { tokensIn: 100, tokensOut: 50, costEstimate: { toNumber: () => 0.42 } },
    });
    const res = await svc.getDailyLlmUsage('tenant-1');
    expect(res).toEqual({ calls: 12, costUsd: 0.42 });
    const where = prisma.usageLog.aggregate.mock.calls[0]![0].where;
    expect(where.tenantId).toBe('tenant-1');
    expect(where.kind).toEqual({ in: ['llm_completion', 'llm_embedding'] });
    expect(where.createdAt.gte).toBeInstanceOf(Date);
  });

  it('queries aggregates scoped to tenant and date range', async () => {
    prisma.usageLog.aggregate.mockResolvedValue({
      _sum: { tokensIn: 100, tokensOut: 50, costEstimate: { toNumber: () => 0.02 } },
      _count: { _all: 3 },
    });
    prisma.$queryRaw
      .mockResolvedValueOnce([{ step: 'generation', tokens_in: 10n, tokens_out: 5n, cost: 0.01, count: 2n }])
      .mockResolvedValueOnce([{ model: 'mistral-small', tokens_in: 10n, tokens_out: 5n, cost: 0.01, count: 2n }])
      .mockResolvedValueOnce([{ step: 'generation', model: 'mistral-small', p50: 120.4, p95: 300.9, count: 2n }])
      .mockResolvedValueOnce([{ day: new Date('2026-11-17T00:00:00Z'), tokens_in: 10n, tokens_out: 5n, cost: 0.01, count: 2n }]);

    const res = await svc.getDashboardStats('tenant-1', { from: new Date('2026-11-01'), to: new Date('2026-11-17') });
    expect(prisma.usageLog.aggregate).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: 'tenant-1' }),
    }));
    expect(res.totals).toMatchObject({ tokensIn: 100, tokensOut: 50, costEstimate: 0.02, count: 3 });
    expect(res.byStep[0]).toMatchObject({ step: 'generation', tokensIn: 10, tokensOut: 5 });
    expect(res.latency[0]).toMatchObject({ step: 'generation', model: 'mistral-small', p50Ms: 120, p95Ms: 301 });
    for (const call of prisma.$queryRaw.mock.calls) {
      expect(JSON.stringify(call)).toContain('tenant-1');
    }
  });
});
