import type { LeadRecord } from '../leads/leads.types';

export type AlertTrigger = 'lead_hot' | 'lead_upgraded' | 'handoff' | 'viewing_request';
export type AlertChannel = 'whatsapp' | 'email' | 'log';

export interface AlertContext {
  tenantId: string;
  tenantName?: string;
  tenantTimezone?: string;
  conversationId?: string;
  lead?: LeadRecord | null;
  handoffId?: string;
  handoffReason?: string;
  trigger: AlertTrigger;
  /** Why it is hot / reason summary for the agent. */
  why: string;
  /** Gist of the last customer message (already truncated/sanitized). */
  lastMessageGist?: string;
  /** Explicit human request should bypass quiet hours. */
  explicitHumanRequest?: boolean;
  /** true for hot/urgent triggers that may bypass quiet hours. */
  urgent?: boolean;
  /** Customer contact ref (phone). */
  customerPhone?: string;
  customerName?: string;
}

export interface RenderedAlert {
  subject: string;
  text: string;
  /** For WhatsApp template: ordered parameter values. */
  templateParams: string[];
  waMeLink?: string;
  shortSummary: string;
}

export interface DeliveryTarget {
  channel: AlertChannel;
  /** Agent whatsapp number or email depending on channel. */
  to?: string;
}

export interface DeliveryResult {
  channel: AlertChannel;
  ok: boolean;
  providerMessageId?: string;
  error?: string;
  skipped?: boolean;
  skipReason?: string;
}

export interface NotificationRecordView {
  id: string;
  status: 'queued' | 'sent' | 'failed' | 'skipped';
  channel: AlertChannel;
  trigger: AlertTrigger;
  attempts: number;
  lastError?: string;
  skipReason?: string;
}
