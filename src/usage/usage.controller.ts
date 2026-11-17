import { Controller, Get, Param, Query } from '@nestjs/common';
import { UsageService } from './usage.service';

@Controller('tenants/:tenantId/usage')
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get()
  async get(
    @Param('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('days') days?: string,
  ) {
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    const daysNum = days ? Number(days) : undefined;
    return this.usage.getDashboardStats(tenantId, { from: fromDate, to: toDate, days: daysNum });
  }
}
