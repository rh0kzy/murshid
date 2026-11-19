import type {
  ConfidenceLevel,
  FaqHit,
  ListingHit,
} from '../knowledge/retrieval.types';
import type { HandoffReasonValue } from '../handoff/handoff.types';
import type { TenantReplySettings } from '../tenants/tenant.types';
import type { InboundEventType } from '../channels/channel-connector.interface';

export type DetectedLanguage = 'ar' | 'en' | 'fr' | 'mixed' | 'arabizi';
export type DetectedScript = 'arabic' | 'latin' | 'mixed';
export type ReplyIntent =
  | 'greeting'
  | 'property_inquiry'
  | 'price_question'
  | 'availability'
  | 'viewing_request'
  | 'faq_policy'
  | 'human_request'
  | 'complaint'
  | 'negotiation'
  | 'spam'
  | 'out_of_scope';
export type ReplySentiment = 'positive' | 'neutral' | 'negative' | 'angry';

/** Persisted per conversation so the customer never repeats themselves. */
export interface ConversationEntities {
  purpose?: 'buy' | 'rent';
  budgetMin?: number;
  budgetMax?: number;
  currency?: string;
  bedrooms?: number;
  bedroomsExact?: boolean;
  area?: string;
  propertyType?: string;
  [key: string]: unknown;
}

export interface Understanding {
  language: DetectedLanguage;
  script: DetectedScript;
  intent: ReplyIntent;
  sentiment: ReplySentiment;
  entities: ConversationEntities;
  /** Short rolling summary of the conversation so far. */
  summary: string;
  wantsHuman: boolean;
  isComplaint: boolean;
  negotiation: boolean;
  legalTopic: boolean;
  unclear: boolean;
}

export interface EngineMessage {
  id?: string;
  body: string;
  type: InboundEventType;
  createdAt?: Date;
}

export interface EngineHistoryMessage {
  direction: 'inbound' | 'outbound';
  body: string;
  createdAt?: Date;
}

export interface EngineConversationState {
  language?: string;
  summary?: string;
  entities?: ConversationEntities;
  unclearTurns: number;
}

export interface EngineInput {
  tenant: TenantReplySettings;
  conversation: EngineConversationState;
  history: EngineHistoryMessage[];
  messages: EngineMessage[];
  /** Present in the live pipeline; optional in offline scenario runs. */
  conversationId?: string;
  /** Offline evaluation only: labels capture records per scenario. */
  observability?: { scenarioId?: string };
}

export type ReplyDecision =
  | { action: 'send'; text: string }
  | {
      action: 'handoff';
      reason: HandoffReasonValue;
      detail?: string;
      /** Optional short holding message sent to the customer. */
      holdingText?: string;
    }
  | { action: 'skip'; reason: string };

export interface ReplyTimings {
  understanding: number;
  retrieval: number;
  generation: number;
  verification: number;
  total: number;
}

export interface LlmUsageRecord {
  step: 'understanding' | 'generation';
  model: string;
  tokensIn: number;
  tokensOut: number;
  costEstimate: number;
  latencyMs: number;
}

export interface RetrievalSnapshot {
  unavailable: boolean;
  confidence: ConfidenceLevel;
  topScore: number | null;
  listings: ListingHit[];
  faqs: FaqHit[];
}

export interface ReplyStepMetrics {
  attempts: number;
  /** False means the deterministic safe fallback was used. */
  valid: boolean;
  mode: 'json' | 'text';
}

export interface ReplyMetrics {
  understanding: ReplyStepMetrics;
  generation?: ReplyStepMetrics;
}

export interface ReplyOutcome {
  decision: ReplyDecision;
  understanding: Understanding;
  entities: ConversationEntities;
  summary: string;
  retrieval: RetrievalSnapshot;
  timings: ReplyTimings;
  usage: LlmUsageRecord[];
  metrics: ReplyMetrics;
}

/** Language used for localized holding / media messages. */
export function replyLanguageFor(language: DetectedLanguage | string | undefined): 'ar' | 'en' | 'fr' {
  if (language === 'ar' || language === 'arabizi' || language === 'mixed') return 'ar';
  if (language === 'fr') return 'fr';
  return 'en';
}
