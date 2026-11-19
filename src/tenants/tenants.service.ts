import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { resolveReplyConfig } from '../reply/reply.config';
import type { ChannelName } from '../channels/channel-connector.interface';
import type {
  TenantsService as TenantsServiceInterface,
  TenantChannelConfig,
} from './tenants.service.interface';
import type { TenantRecord, TenantReplySettings } from './tenant.types';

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
    isDemo: boolean;
    retrievalConfig?: unknown;
    replyConfig?: unknown;
  } | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, slug: true, name: true, isDemo: true, retrievalConfig: true, replyConfig: true },
    });
    if (!tenant) return null;
    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      isDemo: tenant.isDemo,
      retrievalConfig: tenant.retrievalConfig ?? undefined,
      replyConfig: tenant.replyConfig ?? undefined,
    };
  }

  async getReplySettings(tenantId: string): Promise<TenantReplySettings | null> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) return null;
    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      languages: (tenant.languages as string[]) ?? ['ar', 'en'],
      timezone: tenant.timezone,
      isDemo: tenant.isDemo,
      tone: tenant.tone,
      openingHours: tenant.openingHours,
      escalation: tenant.escalation,
      retrievalConfig: tenant.retrievalConfig,
      replyConfig: resolveReplyConfig(tenant.replyConfig),
      alertConfig: tenant.alertConfig ?? tenant.escalation ?? null,
      retentionConfig: tenant.retentionConfig ?? null,
    };
  }

  async getChannelConfig(
    tenantId: string,
    channel: ChannelName,
  ): Promise<TenantChannelConfig | null> {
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

  async listTenants(): Promise<Array<{ id: string; slug: string; name: string; languages: string[]; timezone: string; isDemo: boolean; createdAt: Date; updatedAt: Date }>> {
    const rows = await this.prisma.tenant.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, slug: true, name: true, languages: true, timezone: true, isDemo: true, createdAt: true, updatedAt: true },
    });
    return rows.map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      languages: (t.languages as string[]) ?? [],
      timezone: t.timezone,
      isDemo: t.isDemo,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }));
  }

  async getTenantDetail(tenantId: string): Promise<{
    id: string;
    slug: string;
    name: string;
    languages: string[];
    timezone: string;
    tone: string | null;
    openingHours: unknown;
    escalation: unknown;
    retrievalConfig: unknown;
    replyConfig: unknown;
    alertConfig: unknown;
    retentionConfig: unknown;
    isDemo: boolean;
    createdAt: Date;
    updatedAt: Date;
    channels: Array<{ channel: string; status: string; externalAccountRef: string; displayName: string | null }>;
  } | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { channels: { select: { channel: true, status: true, externalAccountRef: true, displayName: true } } },
    });
    if (!tenant) return null;
    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      languages: (tenant.languages as string[]) ?? [],
      timezone: tenant.timezone,
      tone: tenant.tone,
      openingHours: tenant.openingHours,
      escalation: tenant.escalation,
      retrievalConfig: tenant.retrievalConfig,
      replyConfig: tenant.replyConfig,
      alertConfig: tenant.alertConfig,
      retentionConfig: tenant.retentionConfig,
      isDemo: tenant.isDemo,
      createdAt: tenant.createdAt,
      updatedAt: tenant.updatedAt,
      channels: tenant.channels.map((c) => ({
        channel: c.channel,
        status: c.status,
        externalAccountRef: c.externalAccountRef,
        displayName: c.displayName,
      })),
    };
  }
}
