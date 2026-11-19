import type { ConfidenceLevel } from '../knowledge/retrieval.types';

/**
 * Per-tenant reply engine configuration. Stored as JSON in
 * tenants.reply_config; every threshold lives here (or in retrieval_config for
 * similarity thresholds) so agencies can be tuned with data, not code.
 */
export type MediaHandling = 'ask_to_type' | 'handoff';

export interface ReplyHandoffRules {
  /** Hand off when sentiment is negative or angry. */
  onNegativeSentiment: boolean;
  /** Hand off on explicit complaints (even if sentiment is neutral). */
  onComplaint: boolean;
  /** Never negotiate prices. */
  onNegotiation: boolean;
  /** Legal, mortgage, bank or visa questions are human territory. */
  onLegalMortgageVisa: boolean;
  /** Hand off after N consecutive unclear turns. */
  onRepeatedFailure: boolean;
  maxUnclearTurns: number;
}

export interface ReplyMessages {
  ar: string;
  en: string;
  fr: string;
}

export interface ReplyConfig {
  /** Window that groups rapid customer messages into one reply turn. */
  debounceMs: number;
  /** Abuse/loop protection. */
  maxRepliesPerHour: number;
  /** M6 budgets: inbound customer messages per conversation per rolling hour. */
  maxCustomerMessagesPerHour: number;
  /** M6 budgets: LLM calls per tenant per UTC day (completions + embeddings). */
  maxLlmCallsPerDay: number;
  /** M6 budgets: estimated USD spend per tenant per UTC day. */
  maxCostUsdPerDay: number;
  /** Gate on the retrieval confidence signal before generation. */
  minConfidence: ConfidenceLevel;
  /** Number of previous messages included in prompts. */
  historyMessages: number;
  /** Hard cap on the generated WhatsApp text. */
  maxReplyChars: number;
  /** Empty means "use the chat provider's default model". */
  model?: string;
  /** Optional per-tenant provider overrides (otherwise environment defaults). */
  chatProvider?: 'mistral' | 'openai-compatible' | 'ollama';
  embeddingProvider?: 'mistral' | 'ollama';
  embeddingModel?: string;
  mediaHandling: MediaHandling;
  holdingMessageEnabled: boolean;
  holdingMessages: ReplyMessages;
  askToTypeMessages: ReplyMessages;
  /** Numbers that belong to the business; their messages are ignored. */
  businessPhoneNumbers: string[];
  optOutWords: string[];
  handoff: ReplyHandoffRules;
}

export const DEFAULT_OPT_OUT_WORDS = [
  'stop',
  'unsubscribe',
  'opt out',
  'opt-out',
  'ايقاف',
  'إيقاف',
  'الغاء',
  'إلغاء',
  'وقف',
  'لا ترسل',
] as const;

export const DEFAULT_REPLY_CONFIG: ReplyConfig = {
  debounceMs: 3_000,
  maxRepliesPerHour: 8,
  maxCustomerMessagesPerHour: 20,
  maxLlmCallsPerDay: 200,
  maxCostUsdPerDay: 2,
  minConfidence: 'medium',
  historyMessages: 10,
  maxReplyChars: 600,
  mediaHandling: 'ask_to_type',
  holdingMessageEnabled: true,
  holdingMessages: {
    ar: 'شكرًا لتواصلك. سأتحقق مع أحد مستشارينا وسيتواصل معك في أقرب وقت ممكن.',
    en: "Thanks for reaching out. I'll check with one of our advisors and they'll get back to you as soon as possible.",
    fr: 'Merci de nous avoir contactés. Je vérifie avec un de nos conseillers et il reviendra vers vous dès que possible.',
  },
  askToTypeMessages: {
    ar: 'أرسل سؤالك كتابيًا من فضلك وسأساعدك مباشرة.',
    en: 'Please type your question and I will help you right away.',
    fr: 'Merci d’écrire votre question et je vous aiderai tout de suite.',
  },
  businessPhoneNumbers: [],
  optOutWords: [...DEFAULT_OPT_OUT_WORDS],
  handoff: {
    onNegativeSentiment: true,
    onComplaint: true,
    onNegotiation: true,
    onLegalMortgageVisa: true,
    onRepeatedFailure: true,
    maxUnclearTurns: 2,
  },
};

const CONFIDENCE_RANK: Record<ConfidenceLevel, number> = { low: 0, medium: 1, high: 2 };

export function confidenceRank(level: ConfidenceLevel): number {
  return CONFIDENCE_RANK[level];
}

/** Merge a tenant's reply_config over the safe defaults (validated). */
export function resolveReplyConfig(raw: unknown): ReplyConfig {
  const defaults = DEFAULT_REPLY_CONFIG;
  if (raw === null || raw === undefined || typeof raw !== 'object') {
    return cloneDefaults();
  }
  const input = raw as Record<string, unknown>;
  const number = (key: string, fallback: number, min: number, max: number): number => {
    const value = input[key];
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.min(Math.max(value, min), max)
      : fallback;
  };
  const bool = (key: string, fallback: boolean): boolean =>
    typeof input[key] === 'boolean' ? (input[key] as boolean) : fallback;
  const text = (key: string, fallback: string): string =>
    typeof input[key] === 'string' && input[key].trim() ? (input[key] as string).trim() : fallback;
  const messages = (key: string, fallback: ReplyMessages): ReplyMessages => {
    const value = input[key];
    if (!value || typeof value !== 'object') return { ...fallback };
    const obj = value as Record<string, unknown>;
    return {
      ar: typeof obj['ar'] === 'string' && obj['ar'].trim() ? obj['ar'] : fallback.ar,
      en: typeof obj['en'] === 'string' && obj['en'].trim() ? obj['en'] : fallback.en,
      fr: typeof obj['fr'] === 'string' && obj['fr'].trim() ? obj['fr'] : fallback.fr,
    };
  };
  const handoffRaw =
    input['handoff'] && typeof input['handoff'] === 'object'
      ? (input['handoff'] as Record<string, unknown>)
      : {};
  const handoffBool = (key: string, fallback: boolean): boolean =>
    typeof handoffRaw[key] === 'boolean' ? (handoffRaw[key] as boolean) : fallback;

  const minConfidenceRaw = input['minConfidence'];
  const minConfidence: ConfidenceLevel =
    minConfidenceRaw === 'low' || minConfidenceRaw === 'medium' || minConfidenceRaw === 'high'
      ? minConfidenceRaw
      : defaults.minConfidence;
  const mediaHandling: MediaHandling =
    input['mediaHandling'] === 'handoff' || input['mediaHandling'] === 'ask_to_type'
      ? input['mediaHandling']
      : defaults.mediaHandling;
  const chatProviderRaw = input['chatProvider'];
  const chatProvider =
    chatProviderRaw === 'mistral' ||
    chatProviderRaw === 'openai-compatible' ||
    chatProviderRaw === 'ollama'
      ? chatProviderRaw
      : undefined;
  const embeddingProviderRaw = input['embeddingProvider'];
  const embeddingProvider =
    embeddingProviderRaw === 'mistral' || embeddingProviderRaw === 'ollama'
      ? embeddingProviderRaw
      : undefined;
  const embeddingModel = text('embeddingModel', '');
  const optOutWords = Array.isArray(input['optOutWords'])
    ? input['optOutWords'].filter((word): word is string => typeof word === 'string')
    : defaults.optOutWords;
  const businessPhoneNumbers = Array.isArray(input['businessPhoneNumbers'])
    ? input['businessPhoneNumbers'].filter((n): n is string => typeof n === 'string')
    : defaults.businessPhoneNumbers;

  return {
    debounceMs: number('debounceMs', defaults.debounceMs, 0, 30_000),
    maxRepliesPerHour: number('maxRepliesPerHour', defaults.maxRepliesPerHour, 1, 100),
    maxCustomerMessagesPerHour: number(
      'maxCustomerMessagesPerHour',
      defaults.maxCustomerMessagesPerHour,
      1,
      200,
    ),
    maxLlmCallsPerDay: number('maxLlmCallsPerDay', defaults.maxLlmCallsPerDay, 1, 10_000),
    maxCostUsdPerDay: number('maxCostUsdPerDay', defaults.maxCostUsdPerDay, 0.01, 1_000),
    minConfidence,
    historyMessages: number('historyMessages', defaults.historyMessages, 0, 30),
    maxReplyChars: number('maxReplyChars', defaults.maxReplyChars, 80, 2_000),
    ...(text('model', '') ? { model: text('model', '') } : {}),
    ...(chatProvider ? { chatProvider } : {}),
    ...(embeddingProvider ? { embeddingProvider } : {}),
    ...(embeddingModel ? { embeddingModel } : {}),
    mediaHandling,
    holdingMessageEnabled: bool('holdingMessageEnabled', defaults.holdingMessageEnabled),
    holdingMessages: messages('holdingMessages', defaults.holdingMessages),
    askToTypeMessages: messages('askToTypeMessages', defaults.askToTypeMessages),
    businessPhoneNumbers,
    optOutWords: optOutWords.length > 0 ? optOutWords : defaults.optOutWords,
    handoff: {
      onNegativeSentiment: handoffBool('onNegativeSentiment', defaults.handoff.onNegativeSentiment),
      onComplaint: handoffBool('onComplaint', defaults.handoff.onComplaint),
      onNegotiation: handoffBool('onNegotiation', defaults.handoff.onNegotiation),
      onLegalMortgageVisa: handoffBool(
        'onLegalMortgageVisa',
        defaults.handoff.onLegalMortgageVisa,
      ),
      onRepeatedFailure: handoffBool('onRepeatedFailure', defaults.handoff.onRepeatedFailure),
      maxUnclearTurns: Math.min(
        Math.max(
          typeof handoffRaw['maxUnclearTurns'] === 'number'
            ? handoffRaw['maxUnclearTurns']
            : defaults.handoff.maxUnclearTurns,
          1,
        ),
        10,
      ),
    },
  };
}

function cloneDefaults(): ReplyConfig {
  return {
    ...DEFAULT_REPLY_CONFIG,
    holdingMessages: { ...DEFAULT_REPLY_CONFIG.holdingMessages },
    askToTypeMessages: { ...DEFAULT_REPLY_CONFIG.askToTypeMessages },
    businessPhoneNumbers: [...DEFAULT_REPLY_CONFIG.businessPhoneNumbers],
    optOutWords: [...DEFAULT_REPLY_CONFIG.optOutWords],
    handoff: { ...DEFAULT_REPLY_CONFIG.handoff },
  };
}
