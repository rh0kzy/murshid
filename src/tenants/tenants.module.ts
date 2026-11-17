import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma.module';
import { ChannelCredentialsService } from './channel-credentials.service';
import { TenantsService } from './tenants.service';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [TenantsService, ChannelCredentialsService],
  exports: [TenantsService, ChannelCredentialsService],
})
export class TenantsModule {}
