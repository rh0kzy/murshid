import type { InboundEvent, InboundEventType } from '../channels/channel-connector.interface';
import type { ConversationState } from '../conversations/conversations.types';
import type { ReplyOutcome } from '../reply/reply.types';
import type { TenantReplySettings } from '../tenants/tenant.types';

/** One claimed inbound message belonging to a reply turn. */
export interface TurnMessage {
  id: string;
  body?: string;
  type: InboundEventType;
  providerMessageId?: string;
  createdAt: Date;
}

/** Set by the state-guard step when the bot must not run the engine. */
export type PreAction =
  | 'ignore_own_number'
  | 'opt_out'
  | 'already_handed_off'
  | 'loop_limit'
  | 'media_ask'
  | 'media_handoff'
  | 'budget_limit';

/**
 * Shared mutable context threaded through the ordered pipeline steps.
 * Built by the reply-turn worker AFTER tenant resolution, debounce and claim;
 * each step fills in what it is responsible for.
 */
export interface PipelineContext {
  tenantId: string;
  conversationId: string;
  /** Latest persisted inbound message id (messages table). */
  messageId: string;
  /** Normalized channel event for the latest inbound message. */
  event: InboundEvent;
  /** Inbound messages claimed for this debounced turn, oldest first. */
  messages?: TurnMessage[];

  /** Set by the dedupe step: remaining steps are skipped. */
  duplicate?: boolean;

  /** Loaded once by the state-guard step (merged tenant reply config). */
  tenant?: TenantReplySettings;
  /** Loaded once by the state-guard step (memory, status, opt-out). */
  conversation?: ConversationState;

  /** Set by the state-guard step: the reply engine must not run. */
  preAction?: PreAction;
  /** M6: which budget cap fired (budget_limit only). */
  budgetReason?: 'customer_messages' | 'llm_calls' | 'cost';
  /** Polite ask-to-type text for media messages (media_ask only). */
  mediaText?: string;

  /** Set by the reply-engine step with the full compose outcome. */
  replyOutcome?: ReplyOutcome;
  /** Lead upserted for this turn (used by handoff records/alerts). */
  leadId?: string;
  lead?: import('../leads/leads.types').LeadRecord;
  leadScoring?: {
    previousScore?: 'cold' | 'warm' | 'hot';
    becameHot: boolean;
    meaningfulUpgrade: boolean;
    score: 'cold' | 'warm' | 'hot';
    reasons: string[];
  };

  /** 'high' | 'medium' | 'low' from the retrieval confidence signal. */
  confidenceSignal?: string;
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
