import { postJsonWithRetry } from './http';
import { MissingApiKeyError, type ChatProvider, type LlmCompletionRequest, type LlmCompletionResult } from './llm-provider.interface';

/**
 * Generic OpenAI-compatible chat provider. Same wire format works for Gemini
 * (v1beta/openai), Groq, Cerebras, GitHub Models, OpenRouter and local Ollama
 * (/v1). Configured entirely from the environment — no vendor code paths.
 */
export interface OpenAiCompatibleConfig {
  /** Provider id used for data-policy lookups and usage logs. */
  name: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
}

interface ChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
}

const CHAT_TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 4;

export class OpenAiCompatibleProvider implements ChatProvider {
  readonly name: string;

  constructor(private readonly config: OpenAiCompatibleConfig) {
    this.name = config.name;
  }

  /** Reachability probe used by the eval/scenario scripts (no fabricated results). */
  async isReachable(): Promise<boolean> {
    try {
      await this.complete({
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
        maxTokens: 16,
        temperature: 0,
      });
      return true;
    } catch {
      return false;
    }
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (!this.config.apiKey) throw new MissingApiKeyError(this.name);
    const model = request.model ?? this.config.model;
    const parsed = await postJsonWithRetry<ChatResponse>({
      url: `${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.config.apiKey}`,
      },
      body: {
        model,
        messages: request.messages,
        temperature: request.temperature ?? 0.2,
        max_tokens: request.maxTokens ?? 800,
        ...(request.responseFormat === 'json' ? { response_format: { type: 'json_object' } } : {}),
      },
      timeoutMs: CHAT_TIMEOUT_MS,
      maxAttempts: MAX_ATTEMPTS,
      label: `${this.name} chat`,
    });
    const text = parsed.choices?.[0]?.message?.content ?? '';
    if (!text) throw new Error(`${this.name} chat completion returned an empty message`);
    return {
      text,
      tokensIn: parsed.usage?.prompt_tokens ?? 0,
      tokensOut: parsed.usage?.completion_tokens ?? 0,
      model: parsed.model ?? model,
    };
  }
}
