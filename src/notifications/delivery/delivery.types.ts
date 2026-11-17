import type { AlertChannel } from '../../alerts/alert.types';

export interface AgentDeliveryInput {
  tenantId: string;
  channel: AlertChannel;
  to?: string;
  subject: string;
  text: string;
  template?: { name: string; language: string; params: string[] } | null;
  /** For WhatsApp: agent phone number to check 24h window against. */
  agentWhatsappNumber?: string;
}

export interface AgentDeliveryResult {
  ok: boolean;
  providerMessageId?: string;
  skipped?: boolean;
  skipReason?: string;
  error?: string;
}
