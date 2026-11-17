import type { InboundEvent } from '../channels/channel-connector.interface';

/**
 * Shared mutable context threaded through the ordered pipeline steps.
 * Built by the queue consumer AFTER tenant resolution and persistence;
 * each step fills in what it is responsible for.
 */export interface PipelineContext {
  tenantId: string;
  conversationId: string;
  /** Persisted inbound message id (messages table). */
  messageId: string;
  /** Normalized channel event (already parsed). */
  event: InboundEvent;

  /** Set by the dedupe step: remaining steps are skipped. */
  duplicate?: boolean;

  /** ISO 639-1 language detected for the inbound message. */
  language?: string;
  /** 'positive' | 'neutral' | 'negative' after the sentiment step. */
  sentiment?: string;
  /** Matching listings produced by the retrieval step (knowledge module). */
  retrievedListings?: Array<{ listingId: string; score: number }>;
  /** Confidence score of the draft reply (0..1). */
  confidence?: number;
  /** Draft reply text, present when the bot answers. */
  draftReply?: string;
  /** Set when the message is escalated to a human agent. */
  handoffReason?: string;
}

/**
 * One ordered step of the inbound pipeline. Steps are stateless; state
 * lives in the context.
 */
export interface PipelineStep {
  readonly name: string;
  execute(context: PipelineContext): Promise<void>;
}
