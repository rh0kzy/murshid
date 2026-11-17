import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import type { ChannelName } from '../channels/channel-connector.interface';
import type {
  TenantsService as TenantsServiceInterface,
  TenantChannelConfig,
} from './tenants.service.interface';
import type { TenantRecord } from './tenant.types';

/**
 * Prisma-backed tenant lookup. Only lookups that feed the webhook
 * acknowledge path are implemented; the rest is configuration management
 * (agency onboarding UI / API), which comes later.
 */
@Injectable()
export class TenantsService implements TenantsServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async findByChannelAccountRef(
    channel: ChannelName,
    accountRef: string,
  ): Promise<TenantRecord | null> {
    // Unique index on (channel, external_account_ref) makes this O(1).
    const row = await this.prisma.tenantChannel.findUnique({
      where: {
        channel_externalAccountRef: { channel, externalAccountRef: accountRef },
      },
      include: { tenant: true },
    });
    if (!row || row.status !== 'connected') return null;
    const tenant = row.tenant;
    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      languages: tenant.languages as string[],
      timezone: tenant.timezone,
    };
  }

  async getTenantById(tenantId: string): Promise<{
    id: string;
    slug: string;
    name: string;
    retrievalConfig?: unknown;
  } | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, slug: true, name: true, retrievalConfig: true },
    });
    if (!tenant) return null;
    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      retrievalConfig: tenant.retrievalConfig ?? undefined,
    };
  }

  async getChannelConfig(
    tenantId: string,
    channel: ChannelName,
  ): Promise<TenantChannelConfig | null> {
    // TODO(tenants): decrypt credentials here once at-rest encryption exists.
    const row = await this.prisma.tenantChannel.findUnique({
      where: { tenantId_channel: { tenantId, channel } },
    });
    if (!row) return null;
    return {
      channel: row.channel as ChannelName,
      status: row.status as 'connected' | 'disconnected',
      externalAccountRef: row.externalAccountRef,
      credentials: {},
    };
  }
}
