import { Controller, Get, Param, Query } from '@nestjs/common';
import { MetricsService } from './metrics.service';

@Controller('tenants/:tenantId/metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get('leads')
  leads(@Param('tenantId') tenantId: string) { return this.metrics.leadsSummary(tenantId); }

  @Get('hot-leads-per-day')
  hot(@Param('tenantId') tenantId: string, @Query('days') days?: string) {
    return this.metrics.hotLeadsPerDay(tenantId, days ? Number(days) : 30);
  }

  @Get('handoff-rate')
  handoffRate(@Param('tenantId') tenantId: string) { return this.metrics.handoffRate(tenantId); }

  @Get('time-to-first-alert')
  tta(@Param('tenantId') tenantId: string) { return this.metrics.avgTimeToFirstAlertMs(tenantId); }

  @Get('delivery-success-rate')
  delivery(@Param('tenantId') tenantId: string) { return this.metrics.alertDeliverySuccessRate(tenantId); }
}
