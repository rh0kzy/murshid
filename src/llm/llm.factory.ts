import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { MistralProvider } from './mistral.provider';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';
import { OllamaEmbeddingProvider } from './ollama-embedding.provider';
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

  createEmbedding(override?: string): EmbeddingProvider {
    switch (this.embeddingProviderName(override)) {
      case 'mistral':
        return this.mistral;
      case 'ollama':
        return this.ollamaEmbedding;
    }
  }

  /** True when the provider can be trusted with response_format: json_object. */
  reliableJsonMode(override?: string): boolean {
    const allowed = this.env.LLM_JSON_MODE_PROVIDERS.split(',')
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
