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

/**
 * Human-in-the-loop escalation. Raised when the bot is not confident or
 * the lead is hot; delivered by notification (later: WhatsApp message to
 * the agent, push, email).
 */
export interface HandoffRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  leadId?: string;
  reason: HandoffReasonValue;
  status: 'open' | 'acknowledged' | 'resolved';
  /** Why the bot decided to escalate (LLM summary, confidence, sentiment...). */
  context?: Record<string, unknown>;
  notifiedAt?: string;
  resolvedAt?: string;
}

export interface RaiseHandoffInput {
  conversationId: string;
  leadId?: string;
  reason: HandoffRecord['reason'];
  context?: Record<string, unknown>;
}
