import type { ChannelName } from '../channels/channel-connector.interface';
import type { TenantRecord, TenantReplySettings } from './tenant.types';

/**
 * Tenant-scoped access to agency configuration. Every method takes an
 * explicit tenant identifier — there is no way to query "all tenants".
 */
export interface TenantsService {
  /** Resolve a tenant from its connected channel account (webhook entry point). */
  findByChannelAccountRef(channel: ChannelName, accountRef: string): Promise<TenantRecord | null>;

  /** Load the channel configuration for a tenant (credentials, greeting, etc.). */
  getChannelConfig(tenantId: string, channel: ChannelName): Promise<TenantChannelConfig | null>;

  /** Minimal tenant record incl. optional retrievalConfig (confidence thresholds). */
  getTenantById(tenantId: string): Promise<{
    id: string;
    slug: string;
    name: string;
    retrievalConfig?: unknown;
  } | null>;

  /** Full reply configuration (tone, hours, merged reply_config). */
  getReplySettings(tenantId: string): Promise<TenantReplySettings | null>;
}

/**
 * Channel configuration for one tenant. Credentials here are placeholders:
 * TODO(security): store channel credentials encrypted at rest (KMS or
 * envelope encryption) — never plaintext in the database.
 */
export interface TenantChannelConfig {
  channel: ChannelName;
  status: 'connected' | 'disconnected';
  externalAccountRef: string;
  credentials: Record<string, string>;
}
