/** Credentials shape stored (encrypted) in tenant_channels.credentials. */
export interface WhatsAppCredentials {
  accessToken: string;
  /** Optional per-tenant app secret (single Meta app deployments keep it in env). */
  appSecret?: string;
}
