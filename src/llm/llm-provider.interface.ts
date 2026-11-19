import type { DebugCaptureContext } from './debug-capture';

/**
 * LLM provider abstraction. Murshid never imports a vendor SDK outside this
 * module: swapping Mistral for OpenAI/Anthropic/local means adding one class
 * here and switching LLM_PROVIDER — no call-site changes.
 */
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmJsonSchema {
  name: string;
  schema: Record<string, unknown>;
}

export interface LlmCompletionRequest {
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  model?: string;
  /** Ask the provider for a JSON object response (understanding). */
  responseFormat?: 'json';
  /** Native JSON schema; only sent to providers with that capability. */
  jsonSchema?: LlmJsonSchema;
  /** OpenAI-compatible reasoning effort (Gemini maps it to thinking_level). */
  reasoningEffort?: 'minimal' | 'low' | 'medium' | 'high';
  /** Opt-in diagnostics context; ignored by providers without capture support. */
  debug?: DebugCaptureContext;
}

export interface LlmCompletionResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  model: string;
}

export interface LlmEmbeddingRequest {
  texts: string[];
  model?: string;
}

export interface LlmEmbeddingResult {
  /** Embeddings in the same order as the input texts. */
  embeddings: number[][];
  tokensIn: number;
  model: string;
}

/** Raised when a provider is selected but its credentials are missing. */
export class MissingApiKeyError extends Error {
  constructor(provider: string) {
    super(`Missing API key for LLM provider "${provider}"`);
    this.name = 'MissingApiKeyError';
  }
}

/** Chat completion contract (reply generation, understanding, confidence scoring). */
export interface ChatProvider {
  readonly name: string;
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult>;
}

/**
 * Batch embedding contract for the knowledge base. Implementations MUST retry
 * transient failures with backoff, respect rate limits, and return vectors of
 * the configured dimension; tokensIn feeds usage_logs at the call site.
 */
export interface EmbeddingProvider {
  readonly name: string;
  embedBatch(request: LlmEmbeddingRequest): Promise<LlmEmbeddingResult>;
  embed(text: string, model?: string): Promise<number[]>;
}

/** Legacy combined interface (Mistral implements both halves). */
export type LlmProvider = ChatProvider & EmbeddingProvider;

