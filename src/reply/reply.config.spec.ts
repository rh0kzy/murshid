import {
  DEFAULT_REPLY_CONFIG,
  confidenceRank,
  resolveReplyConfig,
} from './reply.config';

describe('per-tenant reply configuration', () => {
  it('applies safe defaults for missing or invalid values', () => {
    expect(resolveReplyConfig(undefined)).toMatchObject({
      debounceMs: 3_000,
      maxRepliesPerHour: 8,
      minConfidence: 'medium',
      mediaHandling: 'ask_to_type',
      holdingMessageEnabled: true,
    });
    expect(resolveReplyConfig('nonsense')).toEqual(DEFAULT_REPLY_CONFIG);
  });

  it('clamps numeric ranges instead of trusting tenant JSON', () => {
    const config = resolveReplyConfig({
      debounceMs: 999_999,
      maxRepliesPerHour: 0,
      historyMessages: 500,
      maxReplyChars: 10,
      handoff: { maxUnclearTurns: 99 },
    });
    expect(config.debounceMs).toBe(30_000);
    expect(config.maxRepliesPerHour).toBe(1);
    expect(config.historyMessages).toBe(30);
    expect(config.maxReplyChars).toBe(80);
    expect(config.handoff.maxUnclearTurns).toBe(10);
  });

  it('keeps per-language holding and media messages', () => {
    const config = resolveReplyConfig({
      holdingMessages: { ar: 'سيتواصل معك مستشار', en: 'An advisor will reply', fr: '' },
    });
    expect(config.holdingMessages.ar).toBe('سيتواصل معك مستشار');
    expect(config.holdingMessages.en).toBe('An advisor will reply');
    expect(config.holdingMessages.fr).toBe(DEFAULT_REPLY_CONFIG.holdingMessages.fr);
  });

  it('merges handoff rules and opt-out words', () => {
    const config = resolveReplyConfig({
      optOutWords: ['stop', 'لا ترسل'],
      handoff: { onNegotiation: false, maxUnclearTurns: 4 },
    });
    expect(config.optOutWords).toEqual(['stop', 'لا ترسل']);
    expect(config.handoff.onNegotiation).toBe(false);
    expect(config.handoff.maxUnclearTurns).toBe(4);
    expect(config.handoff.onComplaint).toBe(true);
  });

  it('provides safe per-tenant budget caps by default', () => {
    const config = resolveReplyConfig({});
    expect(config.maxCustomerMessagesPerHour).toBe(20);
    expect(config.maxLlmCallsPerDay).toBe(200);
    expect(config.maxCostUsdPerDay).toBe(2);
  });

  it('clamps budget caps instead of trusting tenant JSON', () => {
    const config = resolveReplyConfig({
      maxCustomerMessagesPerHour: 100_000,
      maxLlmCallsPerDay: -5,
      maxCostUsdPerDay: 'free',
    });
    expect(config.maxCustomerMessagesPerHour).toBe(200);
    expect(config.maxLlmCallsPerDay).toBe(1);
    expect(config.maxCostUsdPerDay).toBe(2);
  });

  it('ranks confidence levels', () => {
    expect(confidenceRank('low')).toBeLessThan(confidenceRank('medium'));
    expect(confidenceRank('medium')).toBeLessThan(confidenceRank('high'));
  });

  it('accepts valid per-tenant provider overrides', () => {
    const config = resolveReplyConfig({
      chatProvider: 'openai-compatible',
      embeddingProvider: 'ollama',
      embeddingModel: 'mxbai-embed-large',
      model: 'gemini-3.1-flash-lite',
    });
    expect(config.chatProvider).toBe('openai-compatible');
    expect(config.embeddingProvider).toBe('ollama');
    expect(config.embeddingModel).toBe('mxbai-embed-large');
    expect(config.model).toBe('gemini-3.1-flash-lite');
  });

  it('drops unknown provider overrides instead of trusting tenant JSON', () => {
    const config = resolveReplyConfig({
      chatProvider: 'evil-provider',
      embeddingProvider: 'mistral',
      embeddingModel: '',
    });
    expect(config.chatProvider).toBeUndefined();
    expect(config.embeddingProvider).toBe('mistral');
    expect(config.embeddingModel).toBeUndefined();
  });
});
