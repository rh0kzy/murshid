/* eslint-disable no-console */
/**
 * Shared setup for the offline scripts: builds the SAME providers the app uses
 * from the environment, and refuses to proceed when the configured chat
 * provider is unreachable (the scripts never fabricate a transcript).
 */
import 'dotenv/config';
import { parseEnv, type Env } from '../src/config/env.schema';
import { LlmFactory } from '../src/llm/llm.factory';
import { MistralProvider } from '../src/llm/mistral.provider';
import { OpenAiCompatibleProvider } from '../src/llm/openai-compatible.provider';
import { OllamaEmbeddingProvider } from '../src/llm/ollama-embedding.provider';

export interface ScriptProviders {
  env: Env;
  factory: LlmFactory;
  chatName: string;
  chatModel: string;
  embeddingName: string;
  embeddingModel: string;
}

export function buildProviders(): ScriptProviders {
  const env = parseEnv(process.env);
  const mistral = new MistralProvider(env);
  const openAiChat = new OpenAiCompatibleProvider({
    name: 'openai-compatible',
    baseUrl: env.OPENAI_COMPATIBLE_BASE_URL,
    apiKey: env.OPENAI_COMPATIBLE_API_KEY,
    model: env.OPENAI_COMPATIBLE_MODEL,
    retry: {
      maxAttempts: env.LLM_HTTP_MAX_ATTEMPTS,
      baseDelayMs: env.LLM_RETRY_BASE_DELAY_MS,
      maxDelayMs: env.LLM_RETRY_MAX_DELAY_MS,
    },
  });
  const ollamaChat = new OpenAiCompatibleProvider({
    name: 'ollama',
    baseUrl: `${env.OLLAMA_BASE_URL.replace(/\/$/, '')}/v1`,
    apiKey: env.OPENAI_COMPATIBLE_API_KEY ?? 'ollama',
    model: env.OLLAMA_CHAT_MODEL,
  });
  const ollamaEmbedding = new OllamaEmbeddingProvider({
    baseUrl: env.OLLAMA_BASE_URL,
    model: env.OLLAMA_EMBEDDING_MODEL,
    expectedDimensions: env.EMBEDDING_DIMENSIONS,
    enabled: env.EMBEDDING_PROVIDER === 'ollama',
  });
  const factory = new LlmFactory(mistral, openAiChat, ollamaChat, ollamaEmbedding, env);
  const chatName = factory.chatProviderName();
  const embeddingName = factory.embeddingProviderName();
  return {
    env,
    factory,
    chatName,
    chatModel: factory.defaultChatModel(chatName),
    embeddingName,
    embeddingModel: factory.defaultEmbeddingModel(embeddingName),
  };
}

/** One tiny real call. No network → no results, with a clear banner. */
export async function assertChatReachable(providers: ScriptProviders): Promise<void> {
  const provider = providers.factory.createChat();
  try {
    await provider.complete({
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      maxTokens: 64,
      temperature: 0,
    });
  } catch (error) {
    console.log('════════════════════════════════════════════════════════════');
    console.log('REAL RUN WAS NOT DONE: the configured chat provider is unreachable.');
    console.log(`Provider: ${providers.chatName} | model: ${providers.chatModel}`);
    console.log(`Reason: ${String((error as Error).message).slice(0, 200)}`);
    console.log('Check the provider env vars (base URL, API key, model) in .env.');
    console.log('This script refuses to fabricate results.');
    console.log('════════════════════════════════════════════════════════════');
    process.exit(1);
  }
}

export function printBanner(providers: ScriptProviders, title: string): void {
  console.log('════════════════════════════════════════════════════════════');
  console.log(title);
  console.log(`Chat provider: ${providers.chatName} | model: ${providers.chatModel}`);
  console.log(`Embedding provider: ${providers.embeddingName} | model: ${providers.embeddingModel}`);
  console.log('════════════════════════════════════════════════════════════');
}
