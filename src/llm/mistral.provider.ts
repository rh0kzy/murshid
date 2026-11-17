import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { TransientHttpError } from '../common/retry';
import { MissingApiKeyError } from './llm-provider.interface';
import type {
  LlmCompletionRequest,
  LlmCompletionResult,
  LlmEmbeddingRequest,
  LlmEmbeddingResult,
  LlmProvider,
} from './llm-provider.interface';

/**
 * Mistral implementation. Chat completion is still a stub (reply engine comes
 * later); embeddings are real: batched POST /v1/embeddings with retries,
 * exponential backoff and Retry-After respect — the same transient-error
 * policy as the WhatsApp Graph client.
 *
 * Token usage (usage.prompt_tokens) is returned to the CALLER, which persists
 * it in usage_logs per tenant (the provider stays tenant-agnostic).
 */

const EMBEDDINGS_TIMEOUT_MS = 30_000;
const CHAT_TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 4;
const BATCH_SIZE = 32;

interface MistralEmbeddingResponse {
  data?: Array<{ embedding?: number[] }>;
  usage?: { prompt_tokens?: number };
  model?: string;
}

interface MistralChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
}

@Injectable()
export class MistralProvider implements LlmProvider {
  readonly name = 'mistral';

  constructor(@Inject(ENV) private readonly env: Env) {}

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (!this.env.MISTRAL_API_KEY) {
      throw new MissingApiKeyError(this.name);
    }
    const model = request.model ?? this.env.MISTRAL_MODEL;
    let lastError: Error = new Error('request never attempted');
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await this.completeOnce(request, model);
      } catch (error) {
        lastError = error as Error;
        if (!(error instanceof TransientHttpError)) throw error;
        if (attempt === MAX_ATTEMPTS) break;
        const delay = error.retryAfterMs ?? computeBackoffDelay(attempt);
        await sleep(delay);
      }
    }
    throw lastError;
  }

  private async completeOnce(
    request: LlmCompletionRequest,
    model: string,
  ): Promise<LlmCompletionResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${this.env.MISTRAL_API_BASE_URL}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.env.MISTRAL_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: request.messages,
          temperature: request.temperature ?? 0.2,
          max_tokens: request.maxTokens ?? 800,
          ...(request.responseFormat === 'json'
            ? { response_format: { type: 'json_object' } }
            : {}),
        }),
        signal: controller.signal,
      });
    } catch (error) {
      throw new TransientHttpError(0, `network error: ${String((error as Error).message)}`);
    } finally {
      clearTimeout(timeout);
    }

    const raw = await response.text();
    if (response.ok) {
      const parsed = JSON.parse(raw || '{}') as MistralChatResponse;
      const text = parsed.choices?.[0]?.message?.content ?? '';
      if (!text) throw new Error('Mistral chat completion returned an empty message');
      return {
        text,
        tokensIn: parsed.usage?.prompt_tokens ?? 0,
        tokensOut: parsed.usage?.completion_tokens ?? 0,
        model: parsed.model ?? model,
      };
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      const retryAfterMs = retryAfter ? Number(retryAfter) * 1000 : undefined;
      throw new TransientHttpError(
        429,
        'rate limited',
        Number.isFinite(retryAfterMs) ? retryAfterMs : undefined,
      );
    }
    if (response.status >= 500) {
      throw new TransientHttpError(response.status, `server error: ${raw.slice(0, 200)}`);
    }
    throw new Error(`Mistral API error ${response.status}: ${raw.slice(0, 200)}`);
  }

  async embed(text: string, model?: string): Promise<number[]> {
    const result = await this.embedBatch({ texts: [text], model });
    return result.embeddings[0]!;
  }

  async embedBatch(request: LlmEmbeddingRequest): Promise<LlmEmbeddingResult> {
    if (!this.env.MISTRAL_API_KEY) {
      throw new MissingApiKeyError(this.name);
    }
    const model = request.model ?? this.env.EMBEDDING_MODEL;
    const embeddings: number[][] = [];
    let tokensIn = 0;

    for (let offset = 0; offset < request.texts.length; offset += BATCH_SIZE) {
      const batch = request.texts.slice(offset, offset + BATCH_SIZE);
      const result = await this.embedBatchOnce(batch, model);
      embeddings.push(...result.embeddings);
      tokensIn += result.tokensIn;
    }
    return { embeddings, tokensIn, model };
  }

  private async embedBatchOnce(
    texts: string[],
    model: string,
  ): Promise<{ embeddings: number[][]; tokensIn: number }> {
    let lastError: Error = new Error('request never attempted');
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await this.attempt(texts, model);
      } catch (error) {
        lastError = error as Error;
        if (!(error instanceof TransientHttpError)) throw error;
        if (attempt === MAX_ATTEMPTS) break;
        const delay = error.retryAfterMs ?? computeBackoffDelay(attempt);
        await sleep(delay);
      }
    }
    throw lastError;
  }

  private async attempt(
    texts: string[],
    model: string,
  ): Promise<{ embeddings: number[][]; tokensIn: number }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), EMBEDDINGS_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${this.env.MISTRAL_API_BASE_URL}/v1/embeddings`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.env.MISTRAL_API_KEY}`,
        },
        body: JSON.stringify({ model, input: texts }),
        signal: controller.signal,
      });
    } catch (error) {
      throw new TransientHttpError(0, `network error: ${String((error as Error).message)}`);
    } finally {
      clearTimeout(timeout);
    }

    const raw = await response.text();
    if (response.ok) {
      const parsed = JSON.parse(raw || '{}') as MistralEmbeddingResponse;
      const embeddings = (parsed.data ?? [])
        .map((entry) => entry.embedding)
        .filter((e): e is number[] => Array.isArray(e));
      if (embeddings.length !== texts.length) {
        throw new Error(`Mistral embeddings: expected ${texts.length}, got ${embeddings.length}`);
      }
      return { embeddings, tokensIn: parsed.usage?.prompt_tokens ?? 0 };
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      const retryAfterMs = retryAfter ? Number(retryAfter) * 1000 : undefined;
      throw new TransientHttpError(429, 'rate limited', Number.isFinite(retryAfterMs) ? retryAfterMs : undefined);
    }
    if (response.status >= 500) {
      throw new TransientHttpError(response.status, `server error: ${raw.slice(0, 200)}`);
    }
    // 4xx: terminal (auth, bad request) — no retry.
    throw new Error(`Mistral API error ${response.status}: ${raw.slice(0, 200)}`);
  }
}

/** Pure, unit-testable: 500ms * 2^(attempt-1), capped at 8s. */
export function computeBackoffDelay(attempt: number): number {
  return Math.min(500 * 2 ** (attempt - 1), 8_000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
