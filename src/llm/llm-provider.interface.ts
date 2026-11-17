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
}

export interface LlmCompletionResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  model: string;
}

export interface LlmProvider {
  readonly name: string;

  /** Chat completion (reply generation, qualification extraction, confidence scoring). */
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult>;

  /** Embeddings for the listings knowledge base (vector search). */
  embed(text: string, model?: string): Promise<number[]>;
}
