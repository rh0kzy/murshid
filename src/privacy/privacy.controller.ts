import { Controller, Delete, Param } from '@nestjs/common';
import { PrivacyService } from './privacy.service';

@Controller('tenants/:tenantId/customers')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Delete(':phone/data')
  async deleteCustomer(@Param('tenantId') tenantId: string, @Param('phone') phone: string) {
    return this.privacy.deleteCustomerData(tenantId, decodeURIComponent(phone));
  }
}
