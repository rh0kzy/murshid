import type { AlertChannel, AlertTrigger } from '../alerts/alert.types';

export interface CreateNotificationInput {
  tenantId: string;
  leadId?: string;
  conversationId?: string;
  handoffId?: string;
  channel: AlertChannel;
  trigger: AlertTrigger;
  dedupeKey: string;
  status: 'queued' | 'skipped';
  skipReason?: string;
  payload?: Record<string, unknown>;
}

export interface NotificationJob {
  notificationId: string;
  tenantId: string;
}

export const NOTIFICATIONS_QUEUE = 'notifications';
