export type HandoffReasonValue =
  | 'low_confidence'
  | 'hot_lead'
  | 'customer_requested'
  | 'off_hours'
  | 'retrieval_unavailable'
  | 'negative_sentiment'
  | 'complaint'
  | 'negotiation'
  | 'legal_mortgage_visa'
  | 'repeated_failure'
  | 'verifier_mismatch'
  | 'media_unsupported'
  | 'loop_limit'
  | 'other';

export interface HandoffRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  leadId?: string;
  reason: HandoffReasonValue;
  status: 'open' | 'acknowledged' | 'resolved';
  context?: Record<string, unknown>;
  notifiedAt?: string;
  resolvedAt?: string;
  createdAt?: string;
}

export interface RaiseHandoffInput {
  conversationId: string;
  leadId?: string;
  reason: HandoffRecord['reason'];
  context?: Record<string, unknown>;
}
