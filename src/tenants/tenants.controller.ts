import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { TenantsService } from './tenants.service';

@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  async list() {
    return this.tenants.listTenants();
  }

  @Get(':tenantId')
  async get(@Param('tenantId') tenantId: string) {
    const tenant = await this.tenants.getTenantDetail(tenantId);
    if (!tenant) throw new NotFoundException('tenant not found');
    return tenant;
  }
}
