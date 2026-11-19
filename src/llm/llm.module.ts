import { Module } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { LlmFactory, OPENAI_CHAT, OLLAMA_CHAT } from './llm.factory';
import { MistralProvider } from './mistral.provider';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';
import { OllamaEmbeddingProvider } from './ollama-embedding.provider';

@Module({
  providers: [
    MistralProvider,
    {
      provide: OllamaEmbeddingProvider,
      useFactory: (env: Env) =>
        new OllamaEmbeddingProvider({
          baseUrl: env.OLLAMA_BASE_URL,
          model: env.OLLAMA_EMBEDDING_MODEL,
          expectedDimensions: env.EMBEDDING_DIMENSIONS,
          enabled: env.EMBEDDING_PROVIDER === 'ollama',
        }),
      inject: [ENV],
    },
    {
      provide: OPENAI_CHAT,
      useFactory: (env: Env) =>
        new OpenAiCompatibleProvider({
          name: 'openai-compatible',
          baseUrl: env.OPENAI_COMPATIBLE_BASE_URL,
          apiKey: env.OPENAI_COMPATIBLE_API_KEY,
          model: env.OPENAI_COMPATIBLE_MODEL,
          retry: {
            maxAttempts: env.LLM_HTTP_MAX_ATTEMPTS,
            baseDelayMs: env.LLM_RETRY_BASE_DELAY_MS,
            maxDelayMs: env.LLM_RETRY_MAX_DELAY_MS,
          },
        }),
      inject: [ENV],
    },
    {
      provide: OLLAMA_CHAT,
      useFactory: (env: Env) =>
        new OpenAiCompatibleProvider({
          name: 'ollama',
          baseUrl: `${env.OLLAMA_BASE_URL.replace(/\/$/, '')}/v1`,
          // Ollama's OpenAI-compatible endpoint does not require a real key.
          apiKey: env.OPENAI_COMPATIBLE_API_KEY ?? 'ollama',
          model: env.OLLAMA_CHAT_MODEL,
        }),
      inject: [ENV],
    },
    LlmFactory,
  ],
  exports: [LlmFactory, MistralProvider, OPENAI_CHAT, OLLAMA_CHAT, OllamaEmbeddingProvider],
})
export class LlmModule {}
