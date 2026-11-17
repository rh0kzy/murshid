import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma.module';
import { TenantsService } from './tenants.service';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
