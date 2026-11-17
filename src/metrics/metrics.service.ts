import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class MetricsService {
  constructor(private readonly prisma: PrismaService) {}

  async leadsSummary(tenantId: string) {
    const [byStatus, byScore] = await Promise.all([
      this.prisma.lead.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } }),
      this.prisma.lead.groupBy({ by: ['score'], where: { tenantId }, _count: { _all: true } }),
    ]);
    return {
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
      byScore: Object.fromEntries(byScore.map((r) => [r.score, r._count._all])),
    };
  }

  async hotLeadsPerDay(tenantId: string, days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
      SELECT date_trunc('day', "score_updated_at") AS day, COUNT(*)::bigint AS count
      FROM "leads"
      WHERE "tenant_id" = ${tenantId} AND "score" = 'hot' AND "score_updated_at" >= ${since}
      GROUP BY 1 ORDER BY 1 ASC`;
    return rows.map((r) => ({ day: r.day, count: Number(r.count) }));
  }

  async handoffRate(tenantId: string) {
    const [conversations, handoffs] = await Promise.all([
      this.prisma.conversation.count({ where: { tenantId } }),
      this.prisma.handoff.count({ where: { tenantId } }),
    ]);
    return { conversations, handoffs, rate: conversations ? handoffs / conversations : 0 };
  }

  async avgTimeToFirstAlertMs(tenantId: string) {
    const rows = await this.prisma.$queryRaw<Array<{ avg_ms: number | null }>>`
      SELECT AVG(EXTRACT(EPOCH FROM (n."queued_at" - c."created_at")) * 1000) AS avg_ms
      FROM "notifications" n
      JOIN "conversations" c ON c.id = n."conversation_id"
      WHERE n."tenant_id" = ${tenantId} AND n."status" IN ('queued','sent','skipped')`;
    return { avgMs: rows[0]?.avg_ms ? Number(rows[0].avg_ms) : null };
  }

  async alertDeliverySuccessRate(tenantId: string) {
    const [sent, total] = await Promise.all([
      this.prisma.notification.count({ where: { tenantId, status: 'sent' } }),
      this.prisma.notification.count({ where: { tenantId, status: { in: ['sent', 'failed', 'skipped'] } } }),
    ]);
    return { sent, total, rate: total ? sent / total : 0 };
  }
}
