import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { FailoverChatProvider } from './failover-chat.provider';
import { MistralProvider } from './mistral.provider';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';
import { OllamaEmbeddingProvider } from './ollama-embedding.provider';
import { dataPolicyForProvider, type DataPolicy } from './data-policy';
import type { ChatProvider, EmbeddingProvider, LlmProvider } from './llm-provider.interface';

export const OPENAI_CHAT = 'LLM_OPENAI_COMPATIBLE_CHAT';
export const OLLAMA_CHAT = 'LLM_OLLAMA_CHAT';

export type ChatProviderName = 'mistral' | 'openai-compatible' | 'ollama';
export type EmbeddingProviderName = 'mistral' | 'ollama';

/**
 * Selects chat and embedding providers independently. Per-tenant overrides in
 * reply_config are passed to createChat/createEmbedding by the call sites.
 */
@Injectable()
export class LlmFactory {
  constructor(
    private readonly mistral: MistralProvider,
    @Inject(OPENAI_CHAT) private readonly openAiChat: OpenAiCompatibleProvider,
    @Inject(OLLAMA_CHAT) private readonly ollamaChat: OpenAiCompatibleProvider,
    private readonly ollamaEmbedding: OllamaEmbeddingProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  chatProviderName(override?: string): ChatProviderName {
    const name = override ?? this.env.CHAT_PROVIDER ?? this.env.LLM_PROVIDER;
    if (name === 'mistral' || name === 'openai-compatible' || name === 'ollama') return name;
    throw new Error(`Unknown chat provider "${name}"`);
  }

  embeddingProviderName(override?: string): EmbeddingProviderName {
    const name = override ?? this.env.EMBEDDING_PROVIDER;
    if (name === 'mistral' || name === 'ollama') return name;
    throw new Error(`Unknown embedding provider "${name}"`);
  }

  createChat(override?: string): ChatProvider {
    switch (this.chatProviderName(override)) {
      case 'mistral':
        return this.mistral;
      case 'openai-compatible':
        return this.openAiChat;
      case 'ollama':
        return this.ollamaChat;
    }
  }

  /**
   * Secondary provider used only when the primary fails transiently.
   * Undefined when unset or identical to the primary (no self-failover).
   */
  fallbackChatProviderName(primaryName: ChatProviderName): ChatProviderName | undefined {
    const name = this.env.CHAT_FALLBACK_PROVIDER;
    if (!name || name === primaryName) return undefined;
    return name;
  }

  /**
   * Primary provider, optionally wrapped with the configured fallback.
   * Callers pass `allowFallback: false` when the fallback is blocked by the
   * tenant's data policy — the wrapper is then skipped entirely.
   */
  createChatWithFallback(override?: string, allowFallback = true): ChatProvider {
    const primaryName = this.chatProviderName(override);
    const primary = this.createChat(override);
    const fallbackName = this.fallbackChatProviderName(primaryName);
    if (!allowFallback || !fallbackName) return primary;
    return new FailoverChatProvider(
      primary,
      this.createChat(fallbackName),
      this.env.CHAT_FALLBACK_MODEL ?? this.defaultChatModel(fallbackName),
      this.reliableJsonSchema(fallbackName),
    );
  }

  createEmbedding(override?: string): EmbeddingProvider {
    switch (this.embeddingProviderName(override)) {
      case 'mistral':
        return this.mistral;
      case 'ollama':
        return this.ollamaEmbedding;
    }
  }

  /** Default chat model for a provider (overridable per tenant via reply_config.model). */
  defaultChatModel(name: ChatProviderName): string {
    switch (name) {
      case 'mistral':
        return this.env.MISTRAL_MODEL;
      case 'openai-compatible':
        return this.env.OPENAI_COMPATIBLE_MODEL;
      case 'ollama':
        return this.env.OLLAMA_CHAT_MODEL;
    }
  }

  /** Data policy of a provider, from configuration (used at both call sites). */
  dataPolicyFor(providerName: string): DataPolicy {
    return dataPolicyForProvider(providerName, this.env);
  }

  allowRealTenantData(): boolean {
    return this.env.ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS;
  }

  embeddingDimensions(): number {
    return this.env.EMBEDDING_DIMENSIONS;
  }

  /** Default embedding model for a provider (overridable per tenant). */
  defaultEmbeddingModel(name: EmbeddingProviderName): string {
    return name === 'ollama' ? this.env.OLLAMA_EMBEDDING_MODEL : this.env.EMBEDDING_MODEL;
  }

  /** True when the provider can be trusted with response_format: json_object. */
  reliableJsonMode(override?: string): boolean {
    return this.allows('LLM_JSON_MODE_PROVIDERS', override);
  }

  /**
   * True when the provider supports response_format: json_schema. Verified
   * against Gemini's OpenAI-compatible endpoint; opt-in per provider via env so
   * no other backend is assumed to support it.
   */
  reliableJsonSchema(override?: string): boolean {
    return this.allows('LLM_JSON_SCHEMA_PROVIDERS', override);
  }

  private allows(variable: 'LLM_JSON_MODE_PROVIDERS' | 'LLM_JSON_SCHEMA_PROVIDERS', override?: string): boolean {
    const allowed = this.env[variable]
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
    return allowed.includes(this.chatProviderName(override));
  }

  /** Legacy combined provider: only valid when both halves are Mistral. */
  create(): LlmProvider {
    if (this.chatProviderName() === 'mistral' && this.embeddingProviderName() === 'mistral') {
      return this.mistral;
    }
    throw new Error(
      'LlmFactory.create() only supports Mistral for both chat and embeddings. ' +
        'Use createChat() / createEmbedding() when providers are configured independently.',
    );
  }
}
