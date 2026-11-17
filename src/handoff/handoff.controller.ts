import { Controller, Param, Post } from '@nestjs/common';
import { HandoffService } from './handoff.service';

@Controller('tenants/:tenantId/handoffs')
export class HandoffController {
  constructor(private readonly handoffs: HandoffService) {}

  @Post(':handoffId/close')
  async close(@Param('tenantId') tenantId: string, @Param('handoffId') handoffId: string) {
    const ok = await this.handoffs.close(tenantId, handoffId);
    return { ok };
  }
}
