import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { HandoffService } from './handoff.service';

@Controller('tenants/:tenantId/handoffs')
export class HandoffController {
  constructor(private readonly handoffs: HandoffService) {}

  @Get()
  async list(
    @Param('tenantId') tenantId: string,
    @Query('status') status?: string,
  ) {
    const s = status === 'open' || status === 'acknowledged' || status === 'resolved' ? status : undefined;
    return this.handoffs.list(tenantId, s);
  }

  @Post(':handoffId/close')
  async close(@Param('tenantId') tenantId: string, @Param('handoffId') handoffId: string) {
    const ok = await this.handoffs.close(tenantId, handoffId);
    return { ok };
  }
}
