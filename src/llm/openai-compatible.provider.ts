import { postJsonWithRetry } from './http';
import { recordHttpAttempt } from './debug-capture';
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
  retry?: {
    maxAttempts: number;
    baseDelayMs: number;
    maxDelayMs: number;
  };
}

interface ChatResponse {
  choices?: Array<{
    message?: { content?: string };
    finish_reason?: string;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
}

export interface OpenAiCompatibleStats {
  calls: number;
  attempts: number;
  rateLimited429: number;
  networkErrors: number;
  statusCounts: Record<string, number>;
}

const CHAT_TIMEOUT_MS = 30_000;

export class OpenAiCompatibleProvider implements ChatProvider {
  readonly name: string;
  private stats: OpenAiCompatibleStats = emptyStats();

  constructor(private readonly config: OpenAiCompatibleConfig) {
    this.name = config.name;
  }

  /** In-process counters for measurement runs (429s, attempt counts). */
  statsSnapshot(): OpenAiCompatibleStats {
    return {
      ...this.stats,
      statusCounts: { ...this.stats.statusCounts },
    };
  }

  resetStats(): void {
    this.stats = emptyStats();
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
    this.stats.calls++;
    const body = {
      model,
      messages: request.messages,
      temperature: request.temperature ?? 0.2,
      max_tokens: request.maxTokens ?? 800,
      ...(request.jsonSchema
        ? {
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: request.jsonSchema.name,
                strict: true,
                schema: request.jsonSchema.schema,
              },
            },
          }
        : request.responseFormat === 'json'
          ? { response_format: { type: 'json_object' } }
          : {}),
      ...(request.reasoningEffort ? { reasoning_effort: request.reasoningEffort } : {}),
    };
    const parsed = await postJsonWithRetry<ChatResponse>({
      url: `${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.config.apiKey}`,
      },
      body,
      timeoutMs: CHAT_TIMEOUT_MS,
      maxAttempts: this.config.retry?.maxAttempts ?? 4,
      baseDelayMs: this.config.retry?.baseDelayMs,
      maxDelayMs: this.config.retry?.maxDelayMs,
      label: `${this.name} chat`,
      onAttempt: (attempt) => {
        this.stats.attempts++;
        const key = String(attempt.status);
        this.stats.statusCounts[key] = (this.stats.statusCounts[key] ?? 0) + 1;
        if (attempt.status === 429) this.stats.rateLimited429++;
        if (attempt.status === 0) this.stats.networkErrors++;
        recordHttpAttempt(request.debug, attempt);
      },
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

function emptyStats(): OpenAiCompatibleStats {
  return { calls: 0, attempts: 0, rateLimited429: 0, networkErrors: 0, statusCounts: {} };
}
