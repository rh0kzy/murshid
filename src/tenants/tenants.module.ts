import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma.module';
import { ChannelCredentialsService } from './channel-credentials.service';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [TenantsController],
  providers: [TenantsService, ChannelCredentialsService],
  exports: [TenantsService, ChannelCredentialsService],
})
export class TenantsModule {}
