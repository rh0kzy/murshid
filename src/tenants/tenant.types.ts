import type { ReplyConfig } from '../reply/reply.config';

/** A tenant (agency). One row per agency; everything else scopes to it. */
export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  languages: string[];
  timezone: string;
}

/** Everything the reply engine needs to know about an agency. */
export interface TenantReplySettings extends TenantRecord {
  /** Demo tenants may use providers flagged may-train-on-prompts. Undefined = real tenant. */
  isDemo?: boolean;
  tone: string | null;
  openingHours: unknown;
  escalation: unknown;
  retrievalConfig: unknown;
  /** Already merged with defaults by TenantsService. */
  replyConfig: ReplyConfig;
  /** Raw/merged alert config (scoring, channels, quiet hours, agent contacts). */
  alertConfig: unknown;
  retentionConfig: unknown;
}
