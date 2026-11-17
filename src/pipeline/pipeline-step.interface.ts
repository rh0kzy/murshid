import type { InboundMessageJob } from './inbound-message.job';

/**
 * Shared mutable context threaded through the ordered pipeline steps.
 * Each step fills in what it is responsible for.
 */
export interface PipelineContext {
  job: InboundMessageJob;
  tenantId?: string;
  conversationId?: string;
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
