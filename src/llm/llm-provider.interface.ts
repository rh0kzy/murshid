/**
 * LLM provider abstraction. Murshid never imports a vendor SDK outside this
 * module: swapping Mistral for OpenAI/Anthropic/local means adding one class
 * here and switching LLM_PROVIDER — no call-site changes.
 */
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmCompletionRequest {
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  model?: string;
  /** Ask the provider for a JSON object response (understanding/generation). */
  responseFormat?: 'json';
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

export interface LlmProvider {
  readonly name: string;

  /** Chat completion (reply generation, qualification extraction, confidence scoring). */
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult>;

  /**
   * Batch embeddings for the knowledge base (vector search). Implementations
   * MUST retry transient failures with backoff and respect rate limits; the
   * returned tokensIn feeds usage_logs at the call site.
   */
  embedBatch(request: LlmEmbeddingRequest): Promise<LlmEmbeddingResult>;

  /** Single-text convenience wrapper. */
  embed(text: string, model?: string): Promise<number[]>;
}
